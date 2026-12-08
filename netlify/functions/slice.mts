// POST /api/slice { report, board?, week? } -> { key, report, analysis, drift }
// Cuts one status report open with a model behind Netlify AI Gateway. With a board, the model also reads
// that board's earlier weeks from Netlify Database, so it can see dates that moved and risks that vanished.
import Anthropic from "@anthropic-ai/sdk";
import type { Config } from "@netlify/functions";
import {
  buildRequest, cleanReport, parseAnalysis, reportKey, type Analysis, type Effort, type PreviousReport,
} from "../../lib/analysis.ts";
import { DEMO_BOARD_ID, isBoardId, weekOf } from "../../lib/board.ts";
import { DEMO_NEXT } from "../../site/src/data/reports.ts";
import { cachedAnalysis, detail, isAdmin, json, previousReports, saveAnalysis, takeLiveCall } from "../../lib/server.ts";

const client = new Anthropic({ maxRetries: 1, timeout: 25_000 });

async function cut(report: string, previous: PreviousReport[], model?: string, effort?: Effort) {
  let last: Anthropic.Message | null = null;
  // Small models occasionally return a blank form; one retry costs a fraction of a penny.
  for (let attempt = 0; attempt < 2; attempt++) {
    last = await client.messages.create(buildRequest(report, { previous, model, effort }) as Anthropic.MessageCreateParamsNonStreaming);
    const text = last.content.find((b) => b.type === "text");
    const analysis = parseAnalysis(text && "text" in text ? text.text : null, report);
    if (analysis) return { analysis, msg: last };
  }
  return { analysis: null as Analysis | null, msg: last! };
}

export default async (req: Request) => {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send the report as JSON: { \"report\": \"...\" }." }, 400);
  }
  const clean = cleanReport(body.report);
  if (!clean.ok) return json({ error: clean.error }, 400);
  const report = clean.report;
  const admin = isAdmin(req);

  let previous: PreviousReport[] = [];
  try {
    if (admin && Array.isArray(body.previous)) {
      previous = (body.previous as PreviousReport[]).filter((p) => typeof p?.week === "string" && typeof p?.report === "string");
    } else if (typeof body.board === "string" && isBoardId(body.board)) {
      const week = typeof body.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.week) ? body.week : weekOf(new Date());
      previous = await previousReports(body.board, week);
    }
  } catch (err) {
    console.error("could not load earlier weeks", err);
  }
  const key = await reportKey(report, previous);

  if (!admin) {
    try {
      const hit = await cachedAnalysis(key);
      if (hit) return json({ key, report: hit.report, analysis: hit.analysis, drift: previous.length, cached: true });
      // The sample team's next week is one fixed report, cached once read, so it never counts against the cap.
      const demoNext = body.board === DEMO_BOARD_ID && report === DEMO_NEXT.report;
      if (!demoNext && !(await takeLiveCall())) {
        return json({ error: "Today's free slices are used up. Try one of the samples, or come back tomorrow." }, 429);
      }
    } catch (err) {
      console.error("database unavailable", err);
      return json({ error: "The slicer is having a rest. Try one of the samples for now." }, 503);
    }
  }

  const model = admin && typeof body.model === "string" ? body.model : undefined;
  const effort = admin && (body.effort === "low" || body.effort === "medium" || body.effort === "high") ? body.effort : undefined;
  let result: Awaited<ReturnType<typeof cut>>;
  try {
    result = await cut(report, previous, model, effort);
  } catch (err) {
    console.error("model call failed", err);
    const status = err instanceof Anthropic.RateLimitError ? 429 : 502;
    return json({ error: "The knife slipped. Give it a few seconds and try again.", ...detail(req, err) }, status);
  }
  if (!result.analysis) {
    console.error("unusable answer", result.msg.stop_reason);
    return json({ error: "That one would not cut cleanly. Try rewording, or try a sample." }, 502);
  }
  const analysis = result.analysis;
  try {
    await saveAnalysis(key, report, analysis);
  } catch (err) {
    console.error("could not cache analysis", err);
    if (admin) return json({ key, report, analysis, drift: previous.length, cached: false, ...detail(req, err) });
  }
  return json({ key, report, analysis, drift: previous.length, cached: false });
};

export const config: Config = {
  path: "/api/slice",
  method: "POST",
  rateLimit: { windowLimit: 6, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
