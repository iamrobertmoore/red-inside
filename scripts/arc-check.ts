// Tuning aid: slices the six demo weeks with history through a deployed preview with a chosen model/effort.
// BASE=... ADMIN_TOKEN=... node scripts/arc-check.ts claude-sonnet-5-5 low
import { cleanReport } from "../lib/analysis.ts";
import { DEMO_WEEKS } from "../site/src/data/reports.ts";

const [model, effort] = process.argv.slice(2);
const clean = (t: string) => (cleanReport(t) as { report: string }).report;
for (const [i, w] of DEMO_WEEKS.entries()) {
  const previous = DEMO_WEEKS.slice(0, i).map((p) => ({ week: p.week, report: clean(p.report) }));
  const t0 = Date.now();
  const res = await fetch(`${process.env.BASE}/api/slice`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-token": process.env.ADMIN_TOKEN! },
    body: JSON.stringify({ report: clean(w.report), previous, model, effort }),
  });
  const j = (await res.json()) as any;
  const a = j.analysis;
  console.log(`${w.week} ${((Date.now() - t0) / 1000).toFixed(1)}s`, a ? `${a.redness} ${a.others.length + 1} risks | ${a.headline.title}` : j);
  await new Promise((r) => setTimeout(r, 10_500));
}
