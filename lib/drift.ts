// What moved across a row's weeks, read straight from the reports with no model: each milestone's date as each
// week stated it. This is the evidence behind the drift the model reads, shown so anyone can check it.

const MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";
const DATE = new RegExp(`\\b(?:(w\\/c|week of|week commencing)\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS})[a-z]*\\b`, "gi");

/** Milestones worth tracking, most specific first. */
const MILESTONES: { label: string; pattern: RegExp }[] = [
  { label: "Code freeze", pattern: /\bcode freeze\b/i },
  { label: "Performance testing", pattern: /\b(?:performance|load) test/i },
  { label: "Certification", pattern: /\bcertification\b/i },
  { label: "UAT", pattern: /\b(?:UAT|user acceptance)\b/i },
  { label: "Cutover", pattern: /\bcut-?over\b/i },
  { label: "Go-live", pattern: /\bgo[- ]live\b|\blaunch date\b/i },
];

const HOLDS = /\b(?:unchanged|on track|as planned|holds|still|remains|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

export interface Stated {
  week: string;
  /** "4 Dec", "w/c 7 Dec", or null when the milestone is mentioned with no date. */
  date: string | null;
  /** The words the report used. */
  quote: string;
}

export interface Track {
  label: string;
  stated: Stated[];
  /** True if the date changed or was dropped at some point. */
  moved: boolean;
}

function clauses(report: string): string[] {
  return report
    .split(/(?<=[.!?])\s+|\n+/)
    .flatMap((s) => s.split(/[;,]\s+|\s+(?:and|alongside|while|but)\s+(?=[a-z]+\s)/i))
    .map((c) => c.trim())
    .filter(Boolean);
}

/** The date a clause gives a milestone: the last one, so "moved from 4 Dec to 9 Dec" reads as 9 Dec. */
function lastDate(clause: string): string | null {
  let found: string | null = null;
  for (const m of clause.matchAll(DATE)) {
    const month = m[3].slice(0, 3);
    found = `${m[1] ? "w/c " : ""}${Number(m[2])} ${month[0].toUpperCase()}${month.slice(1).toLowerCase()}`;
  }
  return found;
}

/** Each milestone's stated date, week by week, oldest first. Only milestones mentioned in two or more weeks. */
export function driftTracks(weeks: { week: string; report: string }[]): Track[] {
  const ordered = [...weeks].sort((a, b) => a.week.localeCompare(b.week));
  const tracks: Track[] = [];
  for (const { label, pattern } of MILESTONES) {
    const stated: Stated[] = [];
    for (const w of ordered) {
      // The title line names the report's own week, not a milestone.
      const body = w.report.split("\n").slice(1).join("\n");
      const hits = clauses(body).filter((c) => pattern.test(c));
      // A dated mention wins over a passing one ("before go-live").
      const hit = hits.find((c) => lastDate(c)) ?? hits[0];
      if (!hit) continue;
      let date = lastDate(hit);
      // "unchanged", "on track" or "on Wednesday" keeps the last date rather than dropping it.
      if (!date && stated.length && HOLDS.test(hit)) date = stated[stated.length - 1].date;
      stated.push({ week: w.week, date, quote: hit.replace(/\s+/g, " ").slice(0, 140) });
    }
    if (stated.length < 2) continue;
    // A milestone first mentioned without a date is just talk; start from its first dated mention.
    const first = stated.findIndex((s) => s.date);
    if (first < 0) continue;
    const kept = stated.slice(first);
    const moved = kept.some((s, i) => i > 0 && s.date !== kept[i - 1].date);
    tracks.push({ label, stated: kept, moved });
  }
  return tracks;
}

/** Only the weeks where the stated date changed (plus the first), for a compact line. */
export function changes(track: Track): Stated[] {
  return track.stated.filter((s, i) => i === 0 || s.date !== track.stated[i - 1].date);
}
