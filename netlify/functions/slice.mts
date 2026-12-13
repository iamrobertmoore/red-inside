// POST /api/slice { report, board?, week? } -> { key, report, analysis, drift }
// Cuts one status report open with Claude behind Netlify AI Gateway, then has Gemini, through the same gateway,
// check the sharpest risk against the report before anyone sees it. A disputed risk goes back to Claude once,
// with Gemini's objection, and the new reading is checked again. With a board, both read that board's
// earlier weeks from Netlify Database, so they can see dates that moved and risks that vanished.
// Ask with "Accept: application/x-ndjson" to get each stage as it happens, one JSON object per line.
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { Config } from "@netlify/functions";
import {
  buildRequest, cleanReport, parseAnalysis, partialHeadline, reportKey, type Analysis, type Effort, type Objection, type PreviousReport, type Risk,
} from "../../lib/analysis.ts";
import { CHECK_MODEL, CHECK_MODEL_NAME, CHECK_PROMPT, CHECK_SCHEMA, buildCheckContent, parseCheck, type Check } from "../../lib/check.ts";
import { DEMO_BOARD_ID, isBoardId, weekOf } from "../../lib/board.ts";
import { DEMO_NEXT } from "../../site/src/data/reports.ts";
import { cachedAnalysis, detail, isAdmin, json, previousReports, saveAnalysis, takeLiveCall } from "../../lib/server.ts";

const client = new Anthropic({ maxRetries: 1, timeout: 25_000 });
let gemini: GoogleGenAI | null = null;
const READER_NAME = "Claude Sonnet 5.5";
const CHECK_TIMEOUT_MS = 15_000;

/**
 * Claude's reading. The first attempt streams, and as soon as the headline risk is fully written it is handed to
 * onHeadline, so the page can show it and the check can start while Claude is still writing the rest.
 */
async function cut(report: string, previous: PreviousReport[], model?: string, effort?: Effort, onHeadline?: (h: Risk) => void, objection?: Objection) {
  let last: Anthropic.Message | null = null;
  const params = buildRequest(report, { previous, model, effort, objection }) as Anthropic.MessageCreateParamsNonStreaming;
  // Small models occasionally return a blank form; one retry costs a fraction of a penny.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt === 0 && onHeadline) {
      const stream = client.messages.stream(params);
      let sofar = "";
      let sent = false;
      stream.on("text", (delta) => {
        if (sent) return;
        sofar += delta;
        const h = partialHeadline(sofar);
        if (h.title && h.quote !== undefined && h.detail) {
          sent = true;
          onHeadline({ title: h.title, quote: h.quote, detail: h.detail });
        }
      });
      last = await stream.finalMessage();
    } else {
      last = await client.messages.create(params);
    }
    const text = last.content.find((b) => b.type === "text");
    const analysis = parseAnalysis(text && "text" in text ? text.text : null, report);
    if (analysis) return { analysis, msg: last };
  }
  return { analysis: null as Analysis | null, msg: last! };
}

/** The second reading. It never blocks the cut: on any failure the slice simply has no check. */
async function check(report: string, previous: PreviousReport[], analysis: Analysis, onError?: (err: unknown) => void): Promise<Check | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CHECK_TIMEOUT_MS);
  try {
    gemini ??= new GoogleGenAI({});
    const res = await gemini.models.generateContent({
      model: CHECK_MODEL,
      contents: buildCheckContent(report, previous, analysis),
      config: {
        systemInstruction: CHECK_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: CHECK_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 400,
        abortSignal: abort.signal,
      },
    });
    const parsed = parseCheck(res.text ?? null, CHECK_MODEL_NAME);
    if (!parsed) onError?.(new Error(`unusable check: ${String(res.text).slice(0, 200)}`));
    return parsed;
  } catch (err) {
    console.error("second reading failed", err);
    onError?.(err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type Stage =
  | { stage: "history"; weeks: number }
  | { stage: "reading"; model: string; weeks: number }
  | { stage: "found"; title: string; quote: string }
  | { stage: "checking"; model: string }
  | { stage: "sentback"; model: string; title: string; note: string }
  | { stage: "done"; key: string; report: string; analysis: Analysis; drift: number; cached: boolean; detail?: string }
  | { stage: "error"; status: number; error: string; detail?: string };

async function run(req: Request, body: Record<string, unknown>, emit: (s: Stage) => void): Promise<void> {
  const clean = cleanReport(body.report);
  if (!clean.ok) return emit({ stage: "error", status: 400, error: clean.error });
  const report = clean.report;
  const admin = isAdmin(req);

  let previous: PreviousReport[] = [];
  try {
    if (admin && Array.isArray(body.previous)) {
      previous = (body.previous as PreviousReport[]).filter((p) => typeof p?.week === "string" && typeof p?.report === "string");
    } else if (typeof body.board === "string" && isBoardId(body.board)) {
      const week = typeof body.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.week) ? body.week : weekOf(new Date());
      previous = await previousReports(body.board, week);
      emit({ stage: "history", weeks: previous.length });
    }
  } catch (err) {
    console.error("could not load earlier weeks", err);
  }
  const key = await reportKey(report, previous);

  if (!admin) {
    try {
      const hit = await cachedAnalysis(key);
      if (hit) return emit({ stage: "done", key, report: hit.report, analysis: hit.analysis, drift: previous.length, cached: true });
      // The sample team's next week is one fixed report, cached once read, so it never counts against the cap.
      const demoNext = body.board === DEMO_BOARD_ID && report === DEMO_NEXT.report;
      if (!demoNext && !(await takeLiveCall())) {
        return emit({ stage: "error", status: 429, error: "Today's free slices are used up. Try one of the samples, or come back tomorrow." });
      }
    } catch (err) {
      console.error("database unavailable", err);
      return emit({ stage: "error", status: 503, error: "The slicer is having a rest. Try one of the samples for now." });
    }
  }

  const model = admin && typeof body.model === "string" ? body.model : undefined;
  const effort = admin && (body.effort === "low" || body.effort === "medium" || body.effort === "high") ? body.effort : undefined;
  emit({ stage: "reading", model: READER_NAME, weeks: previous.length });
  let checkError: unknown = null;
  // The check starts on the headline as soon as Claude has written it, and runs while Claude finishes.
  let early: { title: string; result: Promise<Check | null> } | null = null;
  const startCheck = (h: Risk) => {
    emit({ stage: "found", title: h.title, quote: h.quote });
    emit({ stage: "checking", model: CHECK_MODEL_NAME });
    const draft: Analysis = { redness: 0, claimed: "green", headline: h, others: [], honest: "" };
    early = { title: h.title, result: check(report, previous, draft, (e) => (checkError = e)) };
  };
  let result: Awaited<ReturnType<typeof cut>>;
  // Admin only: check a reading that already exists (the precomputed samples) without reading it again.
  const given = admin && body.analysis ? parseAnalysis(body.analysis, report) : null;
  try {
    result = given ? { analysis: given, msg: null as unknown as Anthropic.Message } : await cut(report, previous, model, effort, startCheck);
  } catch (err) {
    console.error("model call failed", err);
    const status = err instanceof Anthropic.RateLimitError ? 429 : 502;
    return emit({ stage: "error", status, error: "The knife slipped. Give it a few seconds and try again.", ...detail(req, err) });
  }
  if (!result.analysis) {
    console.error("unusable answer", result.msg.stop_reason);
    return emit({ stage: "error", status: 502, error: "That one would not cut cleanly. Try rewording, or try a sample." });
  }
  const final = result.analysis;
  const started = early as { title: string; result: Promise<Check | null> } | null;
  let verdict: Check | null;
  if (started && started.title === final.headline.title) {
    verdict = await started.result;
  } else {
    // No early headline (the retry, or a given reading), or Claude's final answer changed it: check the final one.
    if (!started) {
      emit({ stage: "found", title: final.headline.title, quote: final.headline.quote });
      emit({ stage: "checking", model: CHECK_MODEL_NAME });
    }
    verdict = await check(report, previous, final, (e) => (checkError = e));
  }
  let analysis: Analysis = { ...final, check: verdict };
  // A disputed risk goes back to Claude once, with Gemini's objection, and the new reading is checked again.
  if (verdict?.verdict === "disputed") {
    emit({ stage: "sentback", model: verdict.model, title: final.headline.title, note: verdict.note });
    const objection: Objection = { title: final.headline.title, quote: final.headline.quote, note: verdict.note, model: verdict.model };
    try {
      const again = await cut(report, previous, model, effort, undefined, objection);
      if (again.analysis) {
        emit({ stage: "found", title: again.analysis.headline.title, quote: again.analysis.headline.quote });
        emit({ stage: "checking", model: CHECK_MODEL_NAME });
        const second = await check(report, previous, again.analysis, (e) => (checkError = e));
        analysis = { ...again.analysis, check: second, revised: { from: final.headline.title, note: verdict.note, model: verdict.model } };
      }
    } catch (err) {
      // Keep the first reading, flagged as disputed, rather than fail the slice.
      console.error("second reading round failed", err);
    }
  }
  if (admin && checkError) emit({ stage: "error", status: 0, error: "second reading failed", ...detail(req, checkError) });
  try {
    await saveAnalysis(key, report, analysis);
  } catch (err) {
    console.error("could not cache analysis", err);
    if (admin) return emit({ stage: "done", key, report, analysis, drift: previous.length, cached: false, ...detail(req, err) });
  }
  emit({ stage: "done", key, report, analysis, drift: previous.length, cached: false });
}

export default async (req: Request) => {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send the report as JSON: { \"report\": \"...\" }." }, 400);
  }

  if ((req.headers.get("accept") ?? "").includes("application/x-ndjson")) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (s: Stage) => controller.enqueue(encoder.encode(JSON.stringify(s) + "\n"));
        try {
          await run(req, body, emit);
        } catch (err) {
          console.error("slice failed", err);
          emit({ stage: "error", status: 500, error: "The knife slipped. Give it a few seconds and try again." });
        }
        controller.close();
      },
    });
    return new Response(stream, {
      headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
    });
  }

  let final: Stage | null = null;
  await run(req, body, (s) => {
    if (s.stage === "done" || s.stage === "error") final = s;
  });
  const end = final as Stage | null;
  if (!end || end.stage !== "done") {
    const { status = 500, ...rest } = (end ?? { error: "The knife slipped." }) as { status?: number; error: string; detail?: string };
    delete (rest as Record<string, unknown>).stage;
    return json(rest, status);
  }
  const { stage: _stage, ...done } = end;
  return json(done);
};

export const config: Config = {
  path: "/api/slice",
  method: "POST",
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
