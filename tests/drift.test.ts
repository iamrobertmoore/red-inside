import { describe, expect, it } from "vitest";
import { changes, driftTracks } from "../lib/drift.ts";

const W = (week: string, body: string) => ({ week, report: `Project: weekly status, w/c ${week}\n${body}` });

describe("what moved, from the reports alone", () => {
  const weeks = [
    W("2026-11-02", "Testing is booked for w/c 30 Nov, and code freeze is 4 Dec. Go-live: 18 Dec, on track."),
    W("2026-11-09", "Performance testing: approach agreed. Go-live date unchanged."),
    W("2026-11-23", "We have moved code freeze from 4 Dec to 9 Dec to give the work room. Go-live 18 Dec."),
    W("2026-12-07", "Code freeze moves to 11 Dec. Performance testing will happen once the environment is ready. We are confident of finishing before go-live. Go-live Friday 18 Dec remains on track."),
  ];
  const tracks = driftTracks(weeks);
  const byLabel = Object.fromEntries(tracks.map((t) => [t.label, t]));

  it("reads a moved date as the date it moved to", () => {
    expect(changes(byLabel["Code freeze"]).map((s) => s.date)).toEqual(["4 Dec", "9 Dec", "11 Dec"]);
    expect(byLabel["Code freeze"].moved).toBe(true);
  });
  it("keeps a date that is said to hold, and ignores passing mentions", () => {
    expect(byLabel["Go-live"].stated.map((s) => s.date)).toEqual(["18 Dec", "18 Dec", "18 Dec", "18 Dec"]);
    expect(byLabel["Go-live"].moved).toBe(false);
  });
  it("skips a milestone that never had a date", () => {
    expect(byLabel["Performance testing"]).toBeUndefined();
  });
  it("shows a date being dropped as no date", () => {
    const t = driftTracks([
      W("2026-11-02", "The performance test environment is booked for w/c 30 Nov."),
      W("2026-11-16", "Performance testing will happen once the environment is ready."),
    ])[0];
    expect(changes(t).map((s) => s.date)).toEqual(["w/c 30 Nov", null]);
    expect(t.stated[1].quote).toBe("Performance testing will happen once the environment is ready.");
  });
  it("needs at least two weeks", () => {
    expect(driftTracks([W("2026-11-02", "Code freeze is 4 Dec.")])).toEqual([]);
  });
});
