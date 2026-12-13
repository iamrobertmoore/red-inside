// Server-only helpers shared by the functions: database access, responses, limits.
import { getDatabase } from "@netlify/database";
import { MAX_PREVIOUS, type Analysis, type PreviousReport } from "./analysis.ts";
import type { Board, Slice } from "./board.ts";

/** Live model calls allowed per UTC day across all visitors. Samples and repeats never count. */
export const DAILY_LIVE_CAP = Number(process.env.DAILY_LIVE_CAP ?? 15);
/** Pasted reports that were never saved to a board are deleted after this many days. */
export const UNSAVED_RETENTION_DAYS = 2;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export function isAdmin(req: Request): boolean {
  const token = process.env.ADMIN_TOKEN;
  return Boolean(token && token.length >= 32 && req.headers.get("x-admin-token") === token);
}

/** Error text for admin callers only; everyone else gets the friendly message. */
export function detail(req: Request, err: unknown): Record<string, string> {
  return isAdmin(req) ? { detail: err instanceof Error ? `${err.name}: ${err.message}` : String(err) } : {};
}

type Row = Record<string, unknown>;
// The database tag returns plain row objects; this keeps the call sites typed.
export async function query<T extends Row>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> {
  const db = getDatabase();
  return (await (db.sql as unknown as (s: TemplateStringsArray, ...v: unknown[]) => Promise<T[]>)(strings, ...values));
}

export async function cachedAnalysis(key: string): Promise<{ report: string; analysis: Analysis } | null> {
  const rows = await query<{ report: string; analysis: Analysis }>`SELECT report, analysis FROM analyses WHERE key = ${key}`;
  return rows[0] ?? null;
}

export async function saveAnalysis(key: string, report: string, analysis: Analysis): Promise<void> {
  await query`INSERT INTO analyses (key, report, analysis) VALUES (${key}, ${report}, ${JSON.stringify(analysis)}::jsonb)
    ON CONFLICT (key) DO UPDATE SET analysis = EXCLUDED.analysis, created_at = now()`;
  await query`DELETE FROM analyses WHERE created_at < now() - make_interval(days => ${UNSAVED_RETENTION_DAYS})`;
}

/** Counts one live call against today's cap. Returns false when the cap is spent. */
export async function takeLiveCall(): Promise<boolean> {
  const rows = await query<{ live_calls: number }>`INSERT INTO usage_daily (day, live_calls) VALUES (current_date, 1)
    ON CONFLICT (day) DO UPDATE SET live_calls = usage_daily.live_calls + 1 RETURNING live_calls`;
  return Number(rows[0]?.live_calls ?? Infinity) <= DAILY_LIVE_CAP;
}

export async function loadBoard(id: string): Promise<Board | null> {
  const t0 = performance.now();
  const boards = await query<{ id: string; team: string; project: string }>`SELECT id, team, project FROM boards WHERE id = ${id}`;
  if (!boards[0]) return null;
  const slices = await query<{ week: string; report: string; analysis: Analysis }>`
    SELECT to_char(week, 'YYYY-MM-DD') AS week, report, analysis FROM slices WHERE board_id = ${id} ORDER BY week`;
  const served = { rows: slices.length, ms: Math.max(1, Math.round(performance.now() - t0)), at: new Date().toISOString() };
  return { ...boards[0], slices: slices as Slice[], served };
}

/** The board's reports from before the given week, most recent MAX_PREVIOUS, oldest first. */
export async function previousReports(boardId: string, week: string): Promise<PreviousReport[]> {
  const rows = await query<{ week: string; report: string }>`
    SELECT to_char(week, 'YYYY-MM-DD') AS week, report FROM slices
    WHERE board_id = ${boardId} AND week < ${week}::date ORDER BY week DESC LIMIT ${MAX_PREVIOUS}`;
  return rows.reverse();
}
