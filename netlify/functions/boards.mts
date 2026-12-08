// GET  /api/boards/:id                      -> the board and its weekly slices (CDN-cached, purged on write)
// POST /api/boards  { team, project, key }   -> starts a board with this week's slice
// POST /api/boards/:id { key, week? }        -> adds or replaces a week's slice
// Slices are only ever made from analyses the server produced (looked up by key), never from client JSON.
import { purgeCache } from "@netlify/cache";
import type { Config } from "@netlify/functions";
import { DEMO_BOARD_ID, MAX_SLICES_PER_BOARD, boardIdFromPath, cleanName, isBoardId, newBoardId, weekOf } from "../../lib/board.ts";
import { cachedAnalysis, detail, json, loadBoard, query } from "../../lib/server.ts";

const tag = (id: string) => `board-${id}`;
const RECENT_WEEKS = 8;

function pickWeek(v: unknown, now = new Date()): string | null {
  const current = weekOf(now);
  if (v === undefined || v === null || v === "") return current;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || weekOf(new Date(`${v}T12:00:00Z`)) !== v) return null;
  const earliest = new Date(`${current}T00:00:00Z`);
  earliest.setUTCDate(earliest.getUTCDate() - 7 * (RECENT_WEEKS - 1));
  return v <= current && v >= earliest.toISOString().slice(0, 10) ? v : null;
}

async function addSlice(id: string, key: unknown, week: string): Promise<Response | null> {
  if (typeof key !== "string" || !/^[0-9a-f]{32}$/.test(key)) return json({ error: "Slice a report first." }, 400);
  const hit = await cachedAnalysis(key);
  if (!hit) return json({ error: "That slice has expired. Slice the report again, then save it." }, 410);
  const count = await query<{ n: number }>`SELECT count(*)::int AS n FROM slices WHERE board_id = ${id}`;
  if (Number(count[0]?.n) >= MAX_SLICES_PER_BOARD) return json({ error: "This row is full." }, 409);
  await query`INSERT INTO slices (board_id, week, report, analysis, redness)
    VALUES (${id}, ${week}, ${hit.report}, ${JSON.stringify(hit.analysis)}::jsonb, ${hit.analysis.redness})
    ON CONFLICT (board_id, week) DO UPDATE SET report = EXCLUDED.report, analysis = EXCLUDED.analysis,
      redness = EXCLUDED.redness, created_at = now()`;
  return null;
}

export default async (req: Request) => {
  const route = boardIdFromPath(new URL(req.url).pathname);
  const id = route?.id;
  if (!route || (id !== undefined && !isBoardId(id))) return json({ error: "No such board." }, 404);

  try {
    if (req.method === "GET") {
      if (!id) return json({ error: "No such board." }, 404);
      const board = await loadBoard(id);
      if (!board) return json({ error: "No such board." }, 404);
      return json(board, 200, {
        "cache-control": "public, max-age=0, must-revalidate",
        "netlify-cdn-cache-control": "public, durable, s-maxage=604800, stale-while-revalidate=86400",
        "netlify-cache-tag": tag(id),
      });
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Send JSON." }, 400);
    }
    const week = pickWeek(body.week);
    if (!week) return json({ error: "Pick this week or one of the last few." }, 400);

    if (!id) {
      const newId = newBoardId();
      await query`INSERT INTO boards (id, team, project)
        VALUES (${newId}, ${cleanName(body.team, "Our team")}, ${cleanName(body.project, "Our project")})`;
      const problem = await addSlice(newId, body.key, week);
      if (problem) {
        await query`DELETE FROM boards WHERE id = ${newId}`;
        return problem;
      }
      return json({ id: newId }, 201);
    }

    if (id === DEMO_BOARD_ID) return json({ error: "The sample team's row is read-only. Start your own." }, 403);
    if (!(await loadBoard(id))) return json({ error: "No such board." }, 404);
    const problem = await addSlice(id, body.key, week);
    if (problem) return problem;
    await purgeCache({ tags: [tag(id)] }).catch((err) => console.error("purge failed", err));
    return json({ id, week }, 200);
  } catch (err) {
    console.error("board error", err);
    return json({ error: "The board is having a rest. Try again in a moment.", ...detail(req, err) }, 503);
  }
};

export const config: Config = {
  path: ["/api/boards", "/api/boards/:id"],
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
