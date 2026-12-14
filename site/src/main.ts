/// <reference types="vite/client" />
import "@fontsource/big-shoulders-display/800";
import "@fontsource/big-shoulders-display/900";
import "@fontsource/big-shoulders-stencil-display/700";
import "@fontsource/big-shoulders-stencil-display/800";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/public-sans/400.css";
import "@fontsource/public-sans/600.css";
import "./styles.css";
import { fleshSvg, skinSvg } from "./melon.ts";
import { drawCard, shareCard, slackText } from "./share.ts";
import { changes, driftTracks } from "../../lib/drift.ts";
import { DEMO_NEXT, DEMO_PROJECT, DEMO_TEAM, DEMO_WEEKS, SAMPLES } from "./data/reports.ts";
import precomputed from "./data/precomputed.json";
import recorded from "./data/sentback.json";
import { type Analysis, type Risk, MAX_REPORT_CHARS, MIN_REPORT_CHARS, cleanReport, matchColour } from "../../lib/analysis.ts";
import { type Board, type Slice, DEMO_BOARD_ID, fleshColour, isBoardId, orderSlices, trend, weekLabel, weekOf } from "../../lib/board.ts";

// ---------- data ----------

const pre = precomputed as Record<string, { key: string; analysis: Analysis }>;

interface Shown {
  /** Bold first part of the lot line, then the rest. */
  lot: [string, string];
  sample: boolean;
  kind: string;
  report: string;
  analysis: Analysis;
  /** Which crate or week this is, to mark it as current. */
  source: string;
  drift?: number;
  /** Which Netlify primitive produced or holds this reading, in plain words. */
  credit: string;
}

type Mode = "view" | "editing" | "cutting" | "own";

interface SliceResponse { key: string; report: string; analysis: Analysis; drift: number; cached: boolean }
type SliceStage =
  | { stage: "history"; weeks: number }
  | { stage: "reading"; model: string; weeks: number }
  | { stage: "found"; title: string; quote: string }
  | { stage: "checking"; model: string }
  | { stage: "sentback"; model: string; title: string; note: string }
  | ({ stage: "done" } & SliceResponse)
  | { stage: "error"; status: number; error: string };

const DEMO_SLICES: Slice[] = DEMO_WEEKS.flatMap((w) => {
  const hit = pre[`demo-${w.week}`];
  return hit ? [{ week: w.week, report: w.report, analysis: hit.analysis }] : [];
});

const state = {
  boardId: null as string | null,
  board: null as Board | null,
  rowSlices: DEMO_SLICES,
  current: null as Shown | null,
  ownKey: null as string | null,
  /** The sample team's go-live week, once a visitor has had it read live. Never saved. */
  demoNext: null as (Slice & { drift: number }) | null,
  mode: "view" as Mode,
  /** What Netlify Database reported when it last served the sample row. */
  served: null as { rows: number; ms: number } | null,
};

// ---------- elements ----------

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $("stage");
const fleshBox = stage.querySelector<HTMLElement>(".flesh")!;
const skins = [...stage.querySelectorAll<HTMLElement>(".skin")];
const inside = $("inside");
const risk = $("risk");
const hiddenIn = $("hidden-in");
const paste = $<HTMLFormElement>("paste");
const textarea = $<HTMLTextAreaElement>("report");
const pasteCount = $("paste-count");
const pasteWeekWrap = $("paste-week-wrap");
const pasteWeek = $<HTMLSelectElement>("paste-week");
const crates = $("crates");
const lede = $("lede");
const tag = $("tag");
const tagLot = $("tag-lot");
const stampClaimed = $("stamp-claimed");
const stampInside = $("stamp-inside");
const tagCredit = $("tag-credit");
const gradeText = $("grade-text");
const honest = $("honest");
const copyBtn = $<HTMLButtonElement>("copy");
const moreBtn = $<HTMLButtonElement>("more");
const tagError = $("tag-error");
const progress = $("progress");
const checkBox = $("check");
const slackBtn = $<HTMLButtonElement>("slack");
const cardBtn = $<HTMLButtonElement>("card");
const shareNote = $("share-note");
const ownBtn = $<HTMLButtonElement>("own");
const cutBtn = $<HTMLButtonElement>("cut");
const cancelBtn = $<HTMLButtonElement>("cancel");
const keep = $<HTMLFormElement>("keep");
const keepTitle = $("keep-title");
const keepNote = $("keep-note");
const keepNew = $("keep-new");
const keepWeekWrap = $("keep-week-wrap");
const keepWeek = $<HTMLSelectElement>("keep-week");
const keepGo = $<HTMLButtonElement>("keep-go");
const keepError = $("keep-error");
const others = $("others");
const othersList = $("others-list");
const rowTitle = $("row-title");
const rowSub = $("row-sub");
const row = $("row");
const rowFoot = $("row-foot");
const rowNext = $("row-next");
const nextBtn = $<HTMLButtonElement>("next-week");
const replayBtns = [...document.querySelectorAll<HTMLButtonElement>("[data-replay]")];
const moved = $("moved");
const scale = $("scale");
const driftLine = $("drift-line");
const prefill = $<HTMLButtonElement>("prefill");
const honestField = document.querySelector<HTMLElement>(".field-honest")!;
const movedTracks = $("moved-tracks");

const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- helpers ----------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

const GRADE_INK: Record<Analysis["claimed"], string> = {
  green: "var(--stamp-green)",
  amber: "var(--stamp-amber)",
  red: "var(--stamp-red)",
};

async function api<T>(url: string, body?: unknown): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetch(url, body === undefined ? undefined : {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // the rate limiter and the CDN can answer with plain text
    }
    if (!res.ok) return failure(res.status, data);
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, error: OFFLINE };
  }
}

const OFFLINE = "That did not reach the server. Check your connection and try again.";

function failure(status: number, data: unknown): { ok: false; status: number; error: string } {
  const fallback = status === 429
    ? "That is a lot of slicing in one minute. Wait a moment and try again."
    : "Something went wrong on our side. Try again in a moment.";
  const message = (data as { error?: unknown } | null)?.error;
  return { ok: false, status, error: typeof message === "string" ? message : fallback };
}

/** POST /api/slice, reporting each stage of the reading as the function streams it. */
async function sliceLive(body: unknown, onStage: (s: SliceStage) => void): Promise<{ ok: true; data: SliceResponse } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetch("/api/slice", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/x-ndjson" },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body || !(res.headers.get("content-type") ?? "").includes("ndjson")) {
      let data: unknown = null;
      try {
        data = await res.json();
      } catch {
        // the rate limiter answers with plain text
      }
      return res.ok ? { ok: true, data: data as SliceResponse } : failure(res.status, data);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += value;
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const ev = JSON.parse(line) as SliceStage;
        if (ev.stage === "done") {
          const { stage: _s, ...data } = ev;
          return { ok: true, data };
        }
        if (ev.stage === "error") {
          if (ev.status > 0) return { ok: false, status: ev.status, error: ev.error };
          continue;
        }
        onStage(ev);
      }
      if (done) break;
    }
    return failure(502, null);
  } catch {
    return { ok: false, status: 0, error: OFFLINE };
  }
}

function recentWeeks(count = 8): string[] {
  const weeks: string[] = [];
  const d = new Date(`${weekOf(new Date())}T12:00:00Z`);
  for (let i = 0; i < count; i++) {
    weeks.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 7);
  }
  return weeks;
}

function fillWeeks(select: HTMLSelectElement, taken: Set<string>) {
  select.innerHTML = recentWeeks()
    .map((w, i) => {
      const notes = [i === 0 ? "this week" : "", taken.has(w) ? "replaces the saved one" : ""].filter(Boolean).join(", ");
      return `<option value="${w}">${esc(weekLabel(w))}${notes ? ` (${notes})` : ""}</option>`;
    })
    .join("");
}

// ---------- the melon ----------

const LABEL = `<div class="label"><div class="label-head"><span class="label-kind"></span><span class="label-grade"></span></div><p class="label-text"></p></div>`;

fleshBox.innerHTML = fleshSvg();
skins.forEach((skin, i) => (skin.innerHTML = skinSvg(`skin${i}`) + LABEL));

/** Find a quoted phrase in the report, forgiving case, spacing and curly quotes. */
function findQuote(report: string, quote: string): [number, number] | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const pattern = words
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['‘’]/g, "['‘’]").replace(/["“”]/g, '["“”]'))
    .join("\\s+");
  const m = new RegExp(pattern, "i").exec(report);
  return m ? [m.index, m.index + m[0].length] : null;
}

/** The report as HTML, with the phrases that hide risks marked: the sharpest one strongly. */
function markedReport(report: string, a?: Analysis): string {
  if (!a) return esc(report);
  const spans: { from: number; to: number; main: boolean }[] = [];
  [a.headline, ...a.others].forEach((r, i) => {
    const hit = r.quote ? findQuote(report, r.quote) : null;
    if (hit && !spans.some((s) => hit[0] < s.to && hit[1] > s.from)) spans.push({ from: hit[0], to: hit[1], main: i === 0 });
  });
  spans.sort((x, y) => x.from - y.from);
  let html = "";
  let at = 0;
  for (const sp of spans) {
    html += esc(report.slice(at, sp.from)) + `<mark class="${sp.main ? "hide-main" : "hide"}">${esc(report.slice(sp.from, sp.to))}</mark>`;
    at = sp.to;
  }
  return html + esc(report.slice(at));
}

function setLabel(kind: string, grade: string, ink: string, text: string, analysis?: Analysis) {
  for (const skin of skins) {
    skin.querySelector(".label-kind")!.textContent = kind;
    const g = skin.querySelector<HTMLElement>(".label-grade")!;
    g.textContent = grade;
    g.style.color = ink;
    skin.querySelector(".label-text")!.innerHTML = markedReport(text, analysis);
  }
}

function quoteLine(r: Risk): string {
  return r.quote ? `Hidden in <q>${esc(r.quote)}</q>` : "Not in the report at all";
}

/** Largest size at which the risk fits the opened band in at most three lines. */
function fitRisk() {
  const h = stage.clientHeight;
  if (!h) return;
  const room = h * (hiddenIn.offsetHeight ? 0.32 : 0.36) - hiddenIn.offsetHeight;
  let lo = 14;
  let hi = Math.max(lo + 1, Math.min(150, h * 0.22));
  const fits = (size: number) => {
    risk.style.fontSize = `${size}px`;
    const lines = Math.round(risk.offsetHeight / (size * 0.92));
    return lines <= 3 && risk.offsetHeight <= room && risk.scrollWidth <= risk.clientWidth + 1;
  };
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  risk.style.fontSize = `${lo}px`;
}
new ResizeObserver(() => fitRisk()).observe(stage);

let phaseTimer = 0;

function setPhase(phase: string, snap = false) {
  if (snap) {
    stage.classList.add("snap");
    tag.classList.add("snap");
  }
  stage.dataset.phase = phase;
  tag.dataset.phase = phase;
  if (snap) {
    void stage.offsetWidth;
    stage.classList.remove("snap");
    tag.classList.remove("snap");
  }
}

/** Close the melon on the new report, then cut it after a beat. */
function playCut(delay: number) {
  clearTimeout(phaseTimer);
  setPhase("whole", true);
  fitRisk();
  phaseTimer = window.setTimeout(() => setPhase("cut"), reduced ? 0 : delay);
}

// ---------- showing a slice ----------

function show(shown: Shown, delay = 380) {
  const a = { ...shown.analysis, honest: matchColour(shown.analysis.honest, shown.analysis.redness) };
  const s = { ...shown, analysis: a };
  state.current = s;
  setLabel(s.kind, a.claimed, GRADE_INK[a.claimed], s.report, a);
  risk.textContent = a.headline.title;
  hiddenIn.innerHTML = quoteLine(a.headline);

  tagLot.innerHTML = `<b>${esc(s.lot[0])}</b> · ${esc(s.lot[1])}${s.source === "replay" ? ` <span class="sample">Recorded run</span> <button type="button" class="link-ink tag-back" data-back>Back to the sample</button>` : s.sample ? ` <span class="sample">Sample</span>` : ""}`;
  stampClaimed.textContent = `Reported ${a.claimed}`;
  stampClaimed.style.color = GRADE_INK[a.claimed];
  const disputed = a.check?.verdict === "disputed";
  tag.dataset.verdict = a.check?.verdict ?? "";
  stampInside.textContent = disputed ? `${a.redness}% red? disputed` : `${a.redness}% red inside`;
  honestField.textContent = disputed ? "Honest version, but check it first" : "Honest version";
  scale.textContent = scaleLine(a.redness);
  const drift = driftSummary(s);
  driftLine.hidden = !drift;
  driftLine.innerHTML = drift;
  gradeText.textContent = `Reported ${a.claimed}. Inside, it reads ${a.redness}% red: how much risk the wording hides. The sharpest risk: ${a.headline.title}.`;
  tagCredit.textContent = s.credit;
  honest.textContent = a.honest;
  setCheck(a);
  shareNote.textContent = "";
  copyBtn.hidden = false;
  copyBtn.textContent = "Copy the honest sentence";
  delete copyBtn.dataset.done;

  othersList.innerHTML = [a.headline, ...a.others]
    .map(
      (r) => `<li><h3>${esc(r.title)}</h3><p class="hidden-in">${quoteLine(r)}</p><p>${esc(r.detail)}</p></li>`,
    )
    .join("");
  moreBtn.hidden = false;
  moreBtn.textContent = a.others.length ? `Why, and ${inWords(a.others.length)} more inside` : "Why this matters";
  setOthers(false);

  for (const c of crates.querySelectorAll<HTMLElement>(".crate")) c.setAttribute("aria-pressed", String(c.dataset.id === s.source));
  for (const w of row.querySelectorAll<HTMLElement>(".week")) w.setAttribute("aria-current", String(w.dataset.week === s.source));

  playCut(delay);
}

const VERDICT = {
  confirmed: "Confirmed",
  partly: "Partly confirmed",
  disputed: "Disputed",
} as const;

/** The second model's verdict on the sharpest risk, stamped under the honest sentence. */
function setCheck(a: Analysis) {
  const c = a.check;
  checkBox.hidden = !c;
  if (!c) return;
  checkBox.dataset.verdict = c.verdict;
  const r = a.revised;
  const sentBack = r
    ? `<p class="check-line check-sentback"><span class="check-verdict">Sent back</span> ${esc(r.model)} disputed the first reading, &ldquo;${esc(r.from)}&rdquo;: ${esc(r.note)} Claude read the report again.</p>`
    : "";
  checkBox.innerHTML = `<p class="field">Second reading, ${esc(c.model)}</p>${sentBack}<p class="check-line"><span class="check-verdict">${VERDICT[c.verdict]}</span> ${esc(c.note)}</p>`;
}

/** The written scale the reader scores against (the same bands as the prompt), so the figure is not a mystery. */
function scaleLine(redness: number): string {
  const [band, meaning] =
    redness <= 20 ? ["0 to 20", "honest; open items stated plainly"]
      : redness <= 45 ? ["21 to 45", "worth watching, but the status could still hold"]
        : redness <= 70 ? ["46 to 70", "the claimed status is probably wrong"]
          : ["71 to 100", "serious trouble behind a cheerful label"];
  return `Claude's score on a written scale. ${band}: ${meaning}.`;
}

/** The row this cut belongs to, up to and including its week, so plain code can check what moved. */
function rowUpTo(s: Shown): Slice[] {
  if (s.kind !== "Weekly status") return [];
  const all = orderSlices(!state.board && state.demoNext ? [...state.rowSlices, state.demoNext] : state.rowSlices);
  const week = s.source === "demo" ? all[all.length - 1]?.week : s.source;
  const i = all.findIndex((x) => x.week === week);
  return i < 0 ? [] : all.slice(0, i + 1);
}

const TIMES = ["", "once", "twice", "three times", "four times", "five times"];

/** One line of evidence from the saved weeks, found by plain code (lib/drift.ts), not by a model. */
function driftSummary(s: Shown): string {
  const weeks = rowUpTo(s);
  if (weeks.length < 2) return "";
  const parts = driftTracks(weeks)
    .filter((t) => t.moved)
    .map((t) => {
      const later = changes(t).slice(1);
      const lost = later.filter((x) => !x.date).length;
      const moves = later.length - lost;
      const name = t.label.charAt(0).toLowerCase() + t.label.slice(1);
      // Losing the date outright is the sharper fact, so it wins the line.
      return lost ? `${esc(name)} lost its date ${TIMES[lost] ?? `${lost} times`}` : `${esc(name)} moved ${TIMES[moves] ?? `${moves} times`}`;
    });
  if (!parts.length) return "";
  const served = state.served && !state.board && (s.source === "demo" || DEMO_SLICES.some((d) => d.week === s.source)) ? ` (${state.served.rows} rows in ${state.served.ms} ms)` : "";
  return `From the saved weeks in Netlify Database${served}, by plain code: ${parts.join(", ")}. <a href="#moved">See what moved</a>`;
}

/** Who read it, for the credit line: both models when the check ran. */
function readBy(a: Analysis): string {
  return a.check ? `Read by Claude Sonnet 5.5 and checked by ${a.check.model}, both through Netlify AI Gateway` : "Read by Claude Sonnet 5.5 through Netlify AI Gateway";
}

function setOthers(open: boolean) {
  others.hidden = !open;
  moreBtn.setAttribute("aria-expanded", String(open));
}

function demoWeek(week: string): Shown | null {
  const live = state.demoNext?.week === week ? state.demoNext : null;
  const slice = live ?? state.rowSlices.find((s) => s.week === week) ?? DEMO_SLICES.find((s) => s.week === week);
  if (!slice) return null;
  return {
    lot: [DEMO_TEAM, `${DEMO_PROJECT}, ${weekLabel(week)}`],
    sample: true,
    kind: "Weekly status",
    report: slice.report,
    analysis: slice.analysis,
    source: week,
    credit: live
      ? `${readBy(slice.analysis)}, live just now, with the ${inWords(live.drift)} weeks before it from Netlify Database. Not saved.`
      : `${readBy(slice.analysis)}, with the weeks before it, ahead of time. Kept in Netlify Database.`,
  };
}

function boardWeek(board: Board, slice: Slice): Shown {
  return {
    lot: [board.team, `${board.project}, ${weekLabel(slice.week)}`],
    sample: false,
    kind: "Weekly status",
    report: slice.report,
    analysis: slice.analysis,
    source: slice.week,
    credit: `${readBy(slice.analysis)}. Kept on this row in Netlify Database.`,
  };
}

function showSample(id: string) {
  if (id === "demo") {
    const latest = DEMO_SLICES[DEMO_SLICES.length - 1];
    if (latest) show({ ...demoWeek(latest.week)!, source: "demo" });
    return;
  }
  const sample = SAMPLES.find((s) => s.id === id);
  const hit = pre[id];
  if (!sample || !hit) return;
  show({ lot: [sample.label, sample.kind], sample: true, kind: sample.kind, report: sample.report, analysis: hit.analysis, source: id, credit: `${readBy(hit.analysis)}, and saved, so the sample costs nothing to show.` });
}

// ---------- crates ----------

crates.innerHTML = [
  { id: "demo", label: DEMO_PROJECT },
  ...SAMPLES.filter((s) => pre[s.id]).map((s) => ({ id: s.id, label: s.label })),
]
  .map((c) => `<button type="button" class="crate" data-id="${c.id}" aria-pressed="false">${esc(c.label)}</button>`)
  .join("");
tagLot.addEventListener("click", (e) => {
  if (!(e.target as HTMLElement).closest("[data-back]")) return;
  setMode("view");
  showSample("demo");
});
crates.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".crate");
  if (!b?.dataset.id) return;
  setMode("view");
  showSample(b.dataset.id);
});

// ---------- the row ----------

function miniSlice(redness: number): string {
  const seeds: string[] = [];
  const n = Math.max(2, Math.round(redness / 9));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const r = 24 + (i % 2) * 6;
    seeds.push(`<ellipse cx="${(50 + Math.cos(a) * r).toFixed(1)}" cy="${(50 + Math.sin(a) * r).toFixed(1)}" rx="2.2" ry="3.6" transform="rotate(${((a * 180) / Math.PI + 90).toFixed(0)} ${(50 + Math.cos(a) * r).toFixed(1)} ${(50 + Math.sin(a) * r).toFixed(1)})"/>`);
  }
  return `<svg class="slice-mini" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="48" fill="#1d4f27"/><circle cx="50" cy="50" r="48" fill="none" stroke="#0b2612" stroke-width="2"/>
    <circle cx="50" cy="50" r="43.5" fill="#eef3d8"/><circle cx="50" cy="50" r="39" fill="${fleshColour(redness)}"/>
    <g fill="#1a1210">${seeds.join("")}</g></svg>`;
}

function renderRow() {
  const board = state.board;
  const slices = orderSlices(!board && state.demoNext ? [...state.rowSlices, state.demoNext] : state.rowSlices);
  rowNext.hidden = Boolean(board || state.demoNext);
  row.style.setProperty("--weeks", String(Math.max(6, slices.length)));
  row.classList.toggle("row-scroll", slices.length > 12);
  row.innerHTML = slices.length
    ? slices
        .map((s) => {
          const a = s.analysis;
          return `<li class="week${!board && s.week === state.demoNext?.week ? " week-live" : ""}" data-week="${s.week}" aria-current="${state.current?.source === s.week}">
            <button type="button" aria-label="${esc(weekLabel(s.week))}: reported ${a.claimed}, ${a.redness}% red inside. Show this week.">
              ${miniSlice(a.redness)}
              <span class="mini-tag"><span class="mini-week">${esc(weekLabel(s.week).replace("w/c ", ""))}</span><span class="mini-grade" style="color:${GRADE_INK[a.claimed]}">${a.claimed}</span><span class="mini-inside">${a.redness}%</span></span>
              <span class="mini-risk">${esc(a.headline.title)}</span>
            </button></li>`;
        })
        .join("")
    : `<li class="row-empty">No weeks on this row yet.</li>`;

  renderMoved(slices);
  const first = slices[0]?.analysis.redness;
  const last = slices[slices.length - 1]?.analysis.redness;
  const t = trend(slices);
  if (!board) {
    const greens = slices.filter((s) => s.analysis.claimed === "green").length;
    rowTitle.textContent = greens === slices.length ? `Graded green ${inWords(slices.length)} weeks running` : `${DEMO_TEAM}, week by week`;
    rowSub.textContent = `${DEMO_TEAM}'s checkout rebuild. Every report said green. Read with the weeks before it, the inside went from ${first}% to ${last}% red.`;
    return;
  }
  rowTitle.textContent = `${board.team}: ${board.project}`;
  rowSub.textContent =
    slices.length < 2
      ? "One week so far. Add next week's report and it will be read with this one."
      : t.direction === "redder"
        ? `Read week by week, the inside has gone from ${first}% to ${last}% red.`
        : t.direction === "greener"
          ? `Read week by week, the inside has come down from ${first}% to ${last}% red.`
          : `Steady: the inside has stayed around ${last}% red.`;
}

row.addEventListener("click", (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>(".week");
  const week = li?.dataset.week;
  if (!week) return;
  setMode("view");
  if (state.board) {
    const slice = state.rowSlices.find((s) => s.week === week);
    if (slice) show(boardWeek(state.board, slice));
  } else {
    const s = demoWeek(week);
    if (s) show(s);
  }
  stage.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
});

// ---------- modes: viewing, pasting, cutting, your own ----------

/** Dates that moved across the row, quoted from the saved reports themselves. No model involved. */
function renderMoved(slices: Slice[]) {
  const tracks = driftTracks(slices);
  const anyMoved = tracks.some((t) => t.moved);
  const shown = tracks.filter((t) => t.moved || (anyMoved && t.stated.length >= 3));
  moved.hidden = !anyMoved;
  if (!anyMoved) return;
  movedTracks.innerHTML = shown
    .map((t) => {
      const steps = t.moved ? changes(t) : [t.stated[t.stated.length - 1]];
      const items = steps
        .map((st) => `<li class="moved-step${st.date ? "" : " moved-gone"}">
            <span class="moved-date">${st.date ? esc(st.date) : "no date"}</span>
            <span class="moved-week">${t.moved ? esc(weekLabel(st.week)) : `every week, ${inWords(t.stated.length)} reports`}</span>
            <q class="moved-quote">${esc(st.quote)}</q>
          </li>`)
        .join("");
      return `<div class="moved-track${t.moved ? "" : " moved-held"}"><h4>${esc(t.label)}</h4><ol>${items}</ol></div>`;
    })
    .join("");
}

function setMode(m: Mode) {
  state.mode = m;
  const pasting = m === "editing" || m === "cutting";
  ownBtn.hidden = pasting;
  cutBtn.hidden = !pasting;
  cancelBtn.hidden = m === "view";
  paste.hidden = m !== "editing";
  keep.hidden = m !== "own";
  ownBtn.textContent = m === "own" ? "Paste another report" : state.board ? "Paste this week's report" : "Paste your own report";
  cancelBtn.textContent = state.board ? "Back to the row" : "Back to the samples";
  cutBtn.textContent = m === "cutting" ? "Cutting it open" : "Cut it open";
  cutBtn.setAttribute("aria-busy", String(m === "cutting"));
  updateCount();
  if (m !== "own") keepError.hidden = true;
  if (m === "editing" || m === "view") tagError.hidden = true;
}

function updateCount() {
  const n = textarea.value.trim().length;
  pasteCount.textContent =
    n === 0 ? `At least ${MIN_REPORT_CHARS} characters` : n < MIN_REPORT_CHARS ? `${MIN_REPORT_CHARS - n} more characters to go` : `${n.toLocaleString("en-GB")} of ${MAX_REPORT_CHARS.toLocaleString("en-GB")}`;
  cutBtn.disabled = state.mode === "cutting" || n < MIN_REPORT_CHARS;
}

/** The tag while a reading is under way. */
function waitingTag(lot: string) {
  tagLot.innerHTML = lot;
  stampClaimed.textContent = "Awaiting inspection";
  stampClaimed.style.color = "var(--ink-soft)";
  gradeText.textContent = "";
  honest.textContent = "";
  copyBtn.hidden = true;
  moreBtn.hidden = true;
  checkBox.hidden = true;
  tagError.hidden = true;
}

// ---------- the reading, step by step ----------

type StepState = "todo" | "now" | "done";
interface Step { id: string; text: string; state: StepState }
let steps: Step[] = [];
let stepClock = 0;
let stepStarted = 0;

/** Redraw the list when a step changes. The seconds counter ticks separately and is hidden from screen readers,
 * so the live tag announces each step once rather than every second. */
function drawSteps() {
  progress.innerHTML = steps
    .map((st) => `<li data-state="${st.state}"><span class="step-mark" aria-hidden="true"></span><span>${st.text}${st.state === "now" ? ` <span class="step-time" aria-hidden="true"></span>` : ""}</span></li>`)
    .join("");
  tickSteps();
}

function tickSteps() {
  const secs = Math.floor((Date.now() - stepStarted) / 1000);
  const t = progress.querySelector(".step-time");
  if (t) t.textContent = secs > 0 ? `${secs}s` : "";
}

function step(id: string, state: StepState, text?: string) {
  const st = steps.find((x) => x.id === id);
  if (!st) return;
  if (state === "now") {
    for (const x of steps) if (x.state === "now") x.state = "done";
    stepStarted = Date.now();
  }
  st.state = state;
  if (text) st.text = text;
  drawSteps();
}

/** Start the visible checklist for one reading. */
function startSteps(weeks: "board" | "demo" | null) {
  steps = [
    ...(weeks ? [{ id: "history", text: "Fetching the earlier weeks from Netlify Database", state: "now" as StepState }] : []),
    { id: "reading", text: "Claude Sonnet 5.5 reads it through Netlify AI Gateway", state: (weeks ? "todo" : "now") as StepState },
    { id: "checking", text: "Gemini 3.8 Flash checks the sharpest risk against the report", state: "todo" },
    { id: "cut", text: "Cut it open", state: "todo" },
  ];
  stepStarted = Date.now();
  clearInterval(stepClock);
  stepClock = window.setInterval(tickSteps, 1000);
  drawSteps();
}

function stopSteps() {
  clearInterval(stepClock);
}

/** Move the checklist on as the function reports each stage, and mark the phrase it found while the check runs. */
function onStage(ev: SliceStage, report: string, kind: string) {
  if (ev.stage === "history") {
    step("history", "done", ev.weeks ? `Fetched ${inWords(ev.weeks)} earlier week${ev.weeks === 1 ? "" : "s"} from Netlify Database` : "No earlier weeks on the row yet");
  } else if (ev.stage === "reading") {
    step("reading", "now", `${esc(ev.model)} reads it through Netlify AI Gateway${ev.weeks ? `, with the ${inWords(ev.weeks)} weeks before it` : ""}`);
  } else if (ev.stage === "sentback") {
    step("checking", "done", `${esc(ev.model)} disputed it: ${esc(ev.note)}`);
    const at = steps.findIndex((x) => x.id === "cut");
    steps.splice(at, 0, { id: "reread", text: "Claude Sonnet 5.5 reads it again with that objection", state: "todo" }, { id: "recheck", text: "Gemini 3.8 Flash checks the new reading", state: "todo" });
    step("reread", "now");
  } else if (ev.stage === "found" && steps.some((x) => x.id === "reread")) {
    step("reread", "done", `Claude's second reading found: <b>${esc(ev.title)}</b>`);
    const draft: Analysis = { redness: 0, claimed: "green", headline: { title: ev.title, quote: ev.quote, detail: "" }, others: [], honest: "" };
    setLabel(kind, "inspecting", "var(--ink-soft)", report, draft);
  } else if (ev.stage === "checking" && steps.some((x) => x.id === "recheck")) {
    step("recheck", "now");
  } else if (ev.stage === "found") {
    step("reading", "done", `Claude Sonnet 5.5 found: <b>${esc(ev.title)}</b>`);
    const draft: Analysis = { redness: 0, claimed: "green", headline: { title: ev.title, quote: ev.quote, detail: "" }, others: [], honest: "" };
    setLabel(kind, "inspecting", "var(--ink-soft)", report, draft);
    stage.dataset.found = "true";
  } else if (ev.stage === "checking") {
    step("checking", "now", `${esc(ev.model)} checks it against the report while Claude writes the honest sentence`);
  }
}

async function cutNextWeek() {
  setMode("view");
  clearTimeout(phaseTimer);
  setOthers(false);
  nextBtn.disabled = true;
  nextBtn.textContent = "Reading it with the five weeks before it";
  setLabel("Weekly status", "inspecting", "var(--ink-soft)", DEMO_NEXT.report);
  setPhase("cutting", true);
  waitingTag(`<b>${esc(DEMO_TEAM)}</b> · ${esc(DEMO_PROJECT)}, ${esc(weekLabel(DEMO_NEXT.week))} <span class="sample">Sample</span>`);
  startSteps("demo");
  stage.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  const res = await sliceLive({ report: DEMO_NEXT.report, board: DEMO_BOARD_ID, week: DEMO_NEXT.week }, (ev) => onStage(ev, DEMO_NEXT.report, "Weekly status"));
  stopSteps();
  delete stage.dataset.found;
  nextBtn.disabled = false;
  nextBtn.textContent = "Cut next week's report live";
  if (!res.ok) {
    showSample("demo");
    showError(res.error);
    return;
  }
  state.demoNext = { week: DEMO_NEXT.week, report: res.data.report, analysis: res.data.analysis, drift: res.data.drift };
  renderRow();
  show(demoWeek(DEMO_NEXT.week)!, 120);
}

/** A recorded run in which Gemini disputed a deliberately wrong first reading and sent it back. It replays the
 * stages at the speed they streamed; no model is called. A live dispute is rare, so this is the way to see one. */
const RECORDED = recorded as { recorded: string; report: string; wrong: string; events: { ms: number; ev: SliceStage }[]; analysis: Analysis };
let replayTimers: number[] = [];

function replayDisputed() {
  replayTimers.forEach(clearTimeout);
  setMode("view");
  clearTimeout(phaseTimer);
  setOthers(false);
  replayBtns.forEach((b) => (b.disabled = true));
  setLabel("Weekly status", "inspecting", "var(--ink-soft)", RECORDED.report);
  setPhase("cutting", true);
  waitingTag(`<b>${esc(DEMO_TEAM)}</b> · ${esc(DEMO_PROJECT)}, ${esc(weekLabel("2026-12-07"))} <span class="sample">Recorded run</span>`);
  startSteps(null);
  stage.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  const end = RECORDED.events[RECORDED.events.length - 1].ms + 600;
  replayTimers = RECORDED.events
    .filter((e) => e.ev.stage !== "reading")
    .map((e, i) => window.setTimeout(() => {
      onStage(e.ev, RECORDED.report, "Weekly status");
      if (i === 0) step("reading", "done", `A deliberately wrong first reading is handed in: <b>${esc(RECORDED.wrong)}</b>`);
    }, e.ms));
  replayTimers.push(window.setTimeout(() => {
    stopSteps();
    delete stage.dataset.found;
    replayBtns.forEach((b) => (b.disabled = false));
    show({
      lot: [DEMO_TEAM, `${DEMO_PROJECT}, ${weekLabel("2026-12-07")}`],
      sample: true,
      kind: "Weekly status",
      report: RECORDED.report,
      analysis: RECORDED.analysis,
      source: "replay",
      credit: `A recorded run from ${new Date(`${RECORDED.recorded}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}, replayed at the speed it streamed: both models through Netlify AI Gateway, given a wrong first reading on purpose. Nothing is called now. The re-read scored this report ${RECORDED.analysis.redness}% red; the saved reading on the row says ${DEMO_SLICES[DEMO_SLICES.length - 1]?.analysis.redness ?? RECORDED.analysis.redness}%.`,
    }, 120);
  }, end));
}

function startPaste() {
  clearTimeout(phaseTimer);
  setMode("editing");
  setPhase("editing", true);
  setOthers(false);
  tagLot.innerHTML = `<b>${esc(state.board ? state.board.team : "Your report")}</b> · waiting for the cut`;
  stampClaimed.textContent = "Awaiting inspection";
  stampClaimed.style.color = "var(--ink-soft)";
  gradeText.textContent = "";
  honest.textContent = "The honest sentence appears here, ready to copy.";
  copyBtn.hidden = true;
  moreBtn.hidden = true;
  checkBox.hidden = true;
  pasteWeekWrap.hidden = !state.board;
  prefillFrom = state.current?.report ?? "";
  updatePrefill();
  textarea.focus();
}

async function cutOwn() {
  const clean = cleanReport(textarea.value);
  if (!clean.ok) {
    showError(clean.error);
    return;
  }
  setMode("cutting");
  const kind = state.board ? "Weekly status" : "Your report";
  setLabel(kind, "inspecting", "var(--ink-soft)", clean.report);
  setPhase("cutting");
  waitingTag(`<b>${esc(state.board ? state.board.team : "Your report")}</b> · being read now`);
  startSteps(state.board ? "board" : null);
  const body: Record<string, string> = { report: clean.report };
  if (state.board) {
    body.board = state.board.id;
    body.week = pasteWeek.value;
  }
  const res = await sliceLive(body, (ev) => onStage(ev, clean.report, kind));
  stopSteps();
  delete stage.dataset.found;
  if (!res.ok) {
    setMode("editing");
    setPhase("editing", true);
    showError(res.error);
    return;
  }
  const { key, report, analysis, drift } = res.data;
  state.ownKey = key;
  setMode("own");
  prepareKeep();
  const week = state.board ? pasteWeek.value : weekOf(new Date());
  show(
    {
      lot: state.board
        ? [state.board.team, `${weekLabel(week)}, read with ${drift ? `${inWords(drift)} earlier week${drift === 1 ? "" : "s"}` : "no earlier weeks"}`]
        : ["Your report", "just now"],
      sample: false,
      kind: state.board ? "Weekly status" : "Your report",
      report,
      analysis,
      source: "own",
      credit: state.board ? `${readBy(analysis)}, just now, with ${drift ? `${inWords(drift)} earlier week${drift === 1 ? "" : "s"} from Netlify Database` : "no earlier weeks on the row yet"}.` : `${readBy(analysis)}, just now.`,
      drift,
    },
    120,
  );
}

function showError(message: string) {
  tagError.textContent = message;
  tagError.hidden = false;
}

function backToStart() {
  setMode("view");
  if (state.board) {
    const slices = orderSlices(state.rowSlices);
    const latest = slices[slices.length - 1];
    if (latest) show(boardWeek(state.board, latest));
  } else showSample("demo");
}

ownBtn.addEventListener("click", startPaste);
nextBtn.addEventListener("click", () => void cutNextWeek());
replayBtns.forEach((b) => b.addEventListener("click", replayDisputed));
$<HTMLButtonElement>("own-top").addEventListener("click", () => { ownBtn.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" }); startPaste(); });
$<HTMLButtonElement>("edit-top").addEventListener("click", () => {
  ownBtn.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  startPaste();
  prefill.click();
});
cutBtn.addEventListener("click", () => void cutOwn());
cancelBtn.addEventListener("click", backToStart);
paste.addEventListener("submit", (e) => {
  e.preventDefault();
  void cutOwn();
});
textarea.addEventListener("input", () => {
  updateCount();
  updatePrefill();
});

/** A visitor rarely has a status report to hand: let them start from the sample on screen and change a line. */
let prefillFrom = "";
function updatePrefill() {
  prefill.hidden = !prefillFrom || textarea.value.trim().length > 0;
}
prefill.addEventListener("click", () => {
  textarea.value = prefillFrom;
  updateCount();
  updatePrefill();
  textarea.focus();
  textarea.setSelectionRange(0, 0);
  textarea.scrollTop = 0;
});
textarea.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !cutBtn.disabled) {
    e.preventDefault();
    void cutOwn();
  }
  if (e.key === "Escape") backToStart();
});

// ---------- copy and more ----------

copyBtn.addEventListener("click", async () => {
  const text = state.current?.analysis.honest;
  if (!text) return;
  let done = false;
  try {
    await navigator.clipboard.writeText(text);
    done = true;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(honest);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
  copyBtn.textContent = done ? "Copied. Paste it into your update" : "Selected. Press Ctrl+C or Cmd+C";
  copyBtn.dataset.done = "true";
  window.setTimeout(() => {
    copyBtn.textContent = "Copy the honest sentence";
    delete copyBtn.dataset.done;
  }, 2600);
});

moreBtn.addEventListener("click", () => {
  const open = Boolean(others.hidden);
  setOthers(open);
  if (open) others.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
});

const SITE = "https://red-inside.netlify.app";

function shareInput() {
  const s = state.current;
  if (!s) return null;
  // A saved row links to itself; anything else links to the site.
  const url = state.board && s.source !== "own" ? `${SITE}/b/${state.board.id}` : SITE;
  return { lot: s.lot, analysis: s.analysis, sample: s.sample, url };
}

function note(text: string) {
  shareNote.textContent = text;
  window.setTimeout(() => {
    if (shareNote.textContent === text) shareNote.textContent = "";
  }, 3200);
}

slackBtn.addEventListener("click", async () => {
  const input = shareInput();
  if (!input) return;
  try {
    await navigator.clipboard.writeText(slackText(input));
    note("Copied. Paste it into Slack.");
  } catch {
    note("Your browser blocked copying. Try the honest sentence button.");
  }
});

cardBtn.addEventListener("click", async () => {
  const input = shareInput();
  if (!input) return;
  cardBtn.disabled = true;
  try {
    const slug = input.analysis.headline.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-[^-]*$/, "");
    const how = await shareCard(input, `red-inside-${slug}.png`);
    if (how === "saved") note("Saved the card as a PNG.");
  } catch {
    note("Could not draw the card in this browser.");
  }
  cardBtn.disabled = false;
});

// ---------- keep: start a row, or add this week to one ----------

function prepareKeep() {
  keepError.hidden = true;
  keepGo.disabled = false;
  if (state.board) {
    keepTitle.textContent = `Add this to ${state.board.team}'s row`;
    keepNote.textContent = `It goes in as ${weekLabel(pasteWeek.value)}. Next week's report will be read with it.`;
    keepNew.hidden = true;
    keepWeekWrap.hidden = true;
    keepGo.textContent = "Save this week";
  } else {
    keepTitle.textContent = "Keep this on a team row";
    keepNote.textContent = "Each week you add is read with the weeks before it, so slipped dates and quiet risks show up.";
    keepNew.hidden = false;
    keepWeekWrap.hidden = false;
    keepGo.textContent = "Start the row";
    fillWeeks(keepWeek, new Set());
  }
}

keep.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.ownKey) return;
  keepGo.disabled = true;
  keepError.hidden = true;
  const form = new FormData(keep);
  if (!state.board) {
    const res = await api<{ id: string }>("/api/boards", {
      team: form.get("team"),
      project: form.get("project"),
      key: state.ownKey,
      week: keepWeek.value,
    });
    if (res.ok) {
      location.assign(`/b/${res.data.id}?new=1`);
      return;
    }
    keepError.textContent = res.error;
    keepError.hidden = false;
    keepGo.disabled = false;
    return;
  }
  const week = pasteWeek.value;
  const res = await api<{ id: string; week: string }>(`/api/boards/${state.board.id}`, { key: state.ownKey, week });
  if (!res.ok) {
    keepError.textContent = res.error;
    keepError.hidden = false;
    keepGo.disabled = false;
    return;
  }
  const current = state.current;
  if (current) {
    state.rowSlices = orderSlices([...state.rowSlices.filter((s) => s.week !== week), { week, report: current.report, analysis: current.analysis }]);
    current.source = week;
  }
  state.ownKey = null;
  setMode("view");
  renderRow();
  fillWeeks(pasteWeek, new Set(state.rowSlices.map((s) => s.week)));
  rowFoot.querySelector(".row-saved")?.remove();
  rowFoot.insertAdjacentHTML("afterbegin", `<span class="row-saved">Saved ${esc(weekLabel(week))}. </span>`);
  row.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
});

// ---------- start ----------

function boardFoot(isNew: boolean) {
  rowFoot.innerHTML = `${isNew ? "<span class=\"row-saved\">Your row is ready. </span>" : ""}This row lives at this private link. Anyone with the link can see it and add a week, so keep it within the team.
    <button type="button" class="link-btn" id="copy-link">Copy the link</button>`;
  $("copy-link").addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      b.textContent = "Link copied";
    } catch {
      b.textContent = location.origin + location.pathname;
    }
  });
}

async function startBoard(id: string) {
  setMode("view");
  setLabel("Weekly status", "loading", "var(--ink-soft)", "Fetching the row...");
  const res = await api<Board>(`/api/boards/${id}`);
  if (!res.ok) {
    rowFoot.textContent = res.status === 404 ? "There is no row at that link. Check it was copied in full." : res.error;
    startHome(false);
    return;
  }
  const board = res.data;
  state.board = board;
  state.boardId = board.id;
  state.rowSlices = orderSlices(board.slices);
  document.title = `${board.team}: ${board.project} · Red Inside`;
  lede.textContent = `${board.team}'s row for ${board.project}. Paste this week's report to add a slice; it is read with the weeks before it.`;
  fillWeeks(pasteWeek, new Set(state.rowSlices.map((s) => s.week)));
  const isNew = new URLSearchParams(location.search).has("new");
  if (isNew) history.replaceState(null, "", location.pathname);
  boardFoot(isNew);
  showQuery(board);
  setMode("view");
  renderRow();
  const latest = state.rowSlices[state.rowSlices.length - 1];
  if (latest) show(boardWeek(board, latest), 500);
}

/** The SQL behind the row, with what the database reported when it last served it. */
function showQuery(board: Board) {
  const box = document.getElementById("row-query")!;
  const s = board.served;
  if (!s) return;
  if (!state.board) {
    state.served = s;
    if (state.current) {
      const drift = driftSummary(state.current);
      if (drift) driftLine.innerHTML = drift;
    }
  }
  const when = new Date(s.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  document.getElementById("row-query-body")!.innerHTML = `<pre>SELECT to_char(week, 'YYYY-MM-DD') AS week, report, analysis
  FROM slices WHERE board_id = $1 ORDER BY week</pre>
<p>${s.rows} rows from Netlify Database in ${s.ms} ms (${esc(when)} UTC). The answer is then kept at Netlify's edge under a cache tag, and purged the moment a week is saved to the row.</p>
<p>When a new week is cut, the function asks for the weeks before it, and Claude reads them together:</p>
<pre>SELECT to_char(week, 'YYYY-MM-DD') AS week, report FROM slices
  WHERE board_id = $1 AND week &lt; $2 ORDER BY week DESC LIMIT 5</pre>
<p>What moved is then pulled from those reports by plain code, no model, in <code>lib/drift.ts</code>.</p>`;
  box.hidden = false;
}

function startHome(fetchDemo = true) {
  renderRow();
  const latest = DEMO_SLICES[DEMO_SLICES.length - 1];
  if (latest) show({ ...demoWeek(latest.week)!, source: "demo" }, 700);
  if (!fetchDemo) return;
  if (!rowFoot.textContent) rowFoot.textContent = "An invented team, for illustration.";
  void api<Board>(`/api/boards/${DEMO_BOARD_ID}`).then((res) => {
    if (!res.ok || state.board || !res.data.slices?.length) return;
    state.rowSlices = orderSlices(res.data.slices);
    renderRow();
    rowFoot.textContent = "An invented team, for illustration. This row is served from Netlify Database, the same way your team's row would be.";
    showQuery(res.data);
  });
}

function start() {
  const m = location.pathname.match(/^\/b\/([^/]+)\/?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (id === DEMO_BOARD_ID) {
      location.replace("/");
      return;
    }
    if (isBoardId(id)) {
      void startBoard(id);
      return;
    }
    rowFoot.textContent = "There is no row at that link. Check it was copied in full.";
  }
  startHome();
}

/** "/?card" shows only the demo's share card, at its real size: the source of og.png. */
function startCard() {
  const latest = DEMO_SLICES[DEMO_SLICES.length - 1];
  const shown = latest && demoWeek(latest.week);
  if (!shown) return;
  void drawCard({ lot: shown.lot, analysis: shown.analysis, sample: true, url: SITE }).then((c) => {
    document.body.replaceChildren(c);
    document.body.style.cssText = "margin:0;background:#123b1f";
  });
}

// Measure the risk only once the display face is in, so the fit is right first time.
if (location.search === "?card") startCard();
else {
  Promise.race([
    document.fonts.load('800 48px "Big Shoulders Display"'),
    new Promise((r) => setTimeout(r, 500)),
  ]).finally(start);
}

// Netlify's badge waits until the visitor scrolls (see styles.css), so it never sits on the first screen's tag.
const markScrolled = () => {
  if (window.scrollY < 80) return;
  document.documentElement.classList.add("scrolled");
  window.removeEventListener("scroll", markScrolled);
};
window.addEventListener("scroll", markScrolled, { passive: true });
