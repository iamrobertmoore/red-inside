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
import { DEMO_NEXT, DEMO_PROJECT, DEMO_TEAM, DEMO_WEEKS, SAMPLES } from "./data/reports.ts";
import precomputed from "./data/precomputed.json";
import { type Analysis, type Risk, MAX_REPORT_CHARS, MIN_REPORT_CHARS, cleanReport } from "../../lib/analysis.ts";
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
    if (!res.ok) {
      const fallback = res.status === 429
        ? "That is a lot of slicing in one minute. Wait a moment and try again."
        : "Something went wrong on our side. Try again in a moment.";
      const message = (data as { error?: unknown } | null)?.error;
      return { ok: false, status: res.status, error: typeof message === "string" ? message : fallback };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, error: "That did not reach the server. Check your connection and try again." };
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

function show(s: Shown, delay = 380) {
  state.current = s;
  const a = s.analysis;
  setLabel(s.kind, a.claimed, GRADE_INK[a.claimed], s.report, a);
  risk.textContent = a.headline.title;
  hiddenIn.innerHTML = quoteLine(a.headline);

  tagLot.innerHTML = `<b>${esc(s.lot[0])}</b> · ${esc(s.lot[1])}${s.sample ? ` <span class="sample">Sample</span>` : ""}`;
  stampClaimed.textContent = `Reported ${a.claimed}`;
  stampClaimed.style.color = GRADE_INK[a.claimed];
  stampInside.textContent = `${a.redness}% red inside`;
  gradeText.textContent = `Reported ${a.claimed}. Inside, it reads ${a.redness}% red: how much risk the wording hides. The sharpest risk: ${a.headline.title}.`;
  tagCredit.textContent = s.credit;
  honest.textContent = a.honest;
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
      ? `Read live by Claude Sonnet through Netlify AI Gateway, with the ${inWords(live.drift)} weeks before it from Netlify Database. Not saved.`
      : "Read by Claude Sonnet through Netlify AI Gateway, with the weeks before it. Kept in Netlify Database.",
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
    credit: "Read by Claude Sonnet through Netlify AI Gateway. Kept on this row in Netlify Database.",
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
  show({ lot: [sample.label, sample.kind], sample: true, kind: sample.kind, report: sample.report, analysis: hit.analysis, source: id, credit: "Read by Claude Sonnet through Netlify AI Gateway and saved, so the sample costs nothing to show." });
}

// ---------- crates ----------

crates.innerHTML = [
  { id: "demo", label: DEMO_PROJECT },
  ...SAMPLES.filter((s) => pre[s.id]).map((s) => ({ id: s.id, label: s.label })),
]
  .map((c) => `<button type="button" class="crate" data-id="${c.id}" aria-pressed="false">${esc(c.label)}</button>`)
  .join("");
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
    n === 0 ? "" : n < MIN_REPORT_CHARS ? `${MIN_REPORT_CHARS - n} more characters to go` : `${n.toLocaleString("en-GB")} of ${MAX_REPORT_CHARS.toLocaleString("en-GB")}`;
  cutBtn.disabled = state.mode === "cutting" || n < MIN_REPORT_CHARS;
}

/** The tag while a reading is under way. */
function waitingTag(lot: string, note: string) {
  tagLot.innerHTML = lot;
  stampClaimed.textContent = "Awaiting inspection";
  stampClaimed.style.color = "var(--ink-soft)";
  gradeText.textContent = "";
  honest.textContent = note;
  copyBtn.hidden = true;
  moreBtn.hidden = true;
  tagError.hidden = true;
}

async function cutNextWeek() {
  setMode("view");
  clearTimeout(phaseTimer);
  setOthers(false);
  nextBtn.disabled = true;
  nextBtn.textContent = "Reading it with the five weeks before it";
  setLabel("Weekly status", "inspecting", "var(--ink-soft)", DEMO_NEXT.report);
  setPhase("cutting", true);
  waitingTag(`<b>${esc(DEMO_TEAM)}</b> · ${esc(DEMO_PROJECT)}, ${esc(weekLabel(DEMO_NEXT.week))} <span class="sample">Sample</span>`,
    "Reading go-live week with the five weeks before it, fetched from Netlify Database.");
  stage.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  const res = await api<SliceResponse>("/api/slice", { report: DEMO_NEXT.report, board: DEMO_BOARD_ID, week: DEMO_NEXT.week });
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
  pasteWeekWrap.hidden = !state.board;
  textarea.focus();
}

async function cutOwn() {
  const clean = cleanReport(textarea.value);
  if (!clean.ok) {
    showError(clean.error);
    return;
  }
  setMode("cutting");
  setLabel(state.board ? "Weekly status" : "Your report", "inspecting", "var(--ink-soft)", clean.report);
  setPhase("cutting");
  const body: Record<string, string> = { report: clean.report };
  if (state.board) {
    body.board = state.board.id;
    body.week = pasteWeek.value;
  }
  const res = await api<SliceResponse>("/api/slice", body);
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
      credit: state.board ? `Read by Claude Sonnet through Netlify AI Gateway just now, with ${drift ? `${inWords(drift)} earlier week${drift === 1 ? "" : "s"} from Netlify Database` : "no earlier weeks on the row yet"}.` : "Read by Claude Sonnet through Netlify AI Gateway just now.",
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
cutBtn.addEventListener("click", () => void cutOwn());
cancelBtn.addEventListener("click", backToStart);
paste.addEventListener("submit", (e) => {
  e.preventDefault();
  void cutOwn();
});
textarea.addEventListener("input", updateCount);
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
  setMode("view");
  renderRow();
  const latest = state.rowSlices[state.rowSlices.length - 1];
  if (latest) show(boardWeek(board, latest), 500);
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

// Measure the risk only once the display face is in, so the fit is right first time.
Promise.race([
  document.fonts.load('800 48px "Big Shoulders Display"'),
  new Promise((r) => setTimeout(r, 500)),
]).finally(start);
