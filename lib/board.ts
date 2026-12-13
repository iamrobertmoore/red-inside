// A board is one team's row of weekly slices for one project.
import type { Analysis } from "./analysis.ts";

export interface Slice {
  week: string; // ISO date of the Monday that starts the week
  report: string;
  analysis: Analysis;
}

export interface Board {
  id: string;
  team: string;
  project: string;
  slices: Slice[];
  /** How the row came out of the database: rows, milliseconds and when, before the edge cached it. */
  served?: { rows: number; ms: number; at: string };
}

export const DEMO_BOARD_ID = "demo";
export const MAX_SLICES_PER_BOARD = 26;
export const MAX_NAME_CHARS = 60;

/** The Monday (UTC) of the week containing the given date, as YYYY-MM-DD. */
export function weekOf(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7; // Sunday counts as the end of the week
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

/** "w/c 7 Dec" style label. */
export function weekLabel(week: string): string {
  const d = new Date(`${week}T00:00:00Z`);
  return `w/c ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
}

/** An unguessable board id: 12 chars from a 31-symbol alphabet without look-alikes. */
export function newBoardId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const alphabet = "23456789abcdefghjkmnpqrstuvwxyz";
  return Array.from(random(12), (b) => alphabet[b % alphabet.length]).join("");
}

export function isBoardId(id: string): boolean {
  return id === DEMO_BOARD_ID || /^[2-9a-hjkmnp-z]{12}$/.test(id);
}

/** "/api/boards" -> { id: undefined }, "/api/boards/<id>" -> { id }, anything else -> null. */
export function boardIdFromPath(pathname: string): { id: string | undefined } | null {
  const m = pathname.match(/^\/api\/boards(?:\/([^/]+))?\/?$/);
  if (!m) return null;
  return { id: m[1] ? decodeURIComponent(m[1]) : undefined };
}

export function cleanName(v: unknown, fallback: string): string {
  if (typeof v !== "string") return fallback;
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_CHARS);
  return s || fallback;
}

/** Sort slices oldest first and keep the newest per week. */
export function orderSlices(slices: Slice[]): Slice[] {
  const byWeek = new Map<string, Slice>();
  for (const s of slices) byWeek.set(s.week, s);
  return [...byWeek.values()].sort((a, b) => a.week.localeCompare(b.week));
}

/** How the inside has moved across the row, in words a lead would use. */
export function trend(slices: Slice[]): { direction: "redder" | "greener" | "steady"; change: number } {
  const ordered = orderSlices(slices);
  if (ordered.length < 2) return { direction: "steady", change: 0 };
  const first = ordered[0].analysis.redness;
  const last = ordered[ordered.length - 1].analysis.redness;
  const change = last - first;
  if (Math.abs(change) < 10) return { direction: "steady", change };
  return { direction: change > 0 ? "redder" : "greener", change };
}

/** Flesh colour for a redness score: pale pink-white when fine, deep red when not. */
export function fleshColour(redness: number): string {
  const t = Math.max(0, Math.min(100, redness)) / 100;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  // from a pale rind-white (#f4efe0) to watermelon red (#d8283a)
  return `rgb(${mix(244, 216)}, ${mix(239, 40)}, ${mix(224, 58)})`;
}
