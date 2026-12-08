import { describe, expect, it } from "vitest";
import { type Analysis } from "../lib/analysis.ts";
import { CHECK_MODEL_NAME, buildCheckContent, parseCheck } from "../lib/check.ts";

const REPORT = "Status: GREEN. Load testing will happen once the environment is ready. Go-live 18 Dec on track.";
const ANALYSIS: Analysis = {
  redness: 70,
  claimed: "green",
  headline: { title: "Load testing has no date", quote: "once the environment is ready", detail: "No date is given for load testing." },
  others: [],
  honest: "We are amber: load testing has no date yet, so 18 Dec is at risk; we will confirm a date by Friday.",
};
const LONG_DASH = String.fromCharCode(0x2014);

describe("second reading", () => {
  it("shows the checker the report, the earlier weeks and the reading it must check", () => {
    const c = buildCheckContent(REPORT, [{ week: "2026-11-30", report: "Earlier week." }], ANALYSIS);
    expect(c.indexOf("Earlier week.")).toBeLessThan(c.indexOf(REPORT));
    expect(c).toContain("Sharpest hidden risk: Load testing has no date");
    expect(c).toContain('Hidden in the phrase: "once the environment is ready"');
    expect(c).toContain("Honest sentence offered: We are amber");
  });
  it("says so when the risk has no single phrase", () => {
    const c = buildCheckContent(REPORT, [], { ...ANALYSIS, headline: { ...ANALYSIS.headline, quote: "" } });
    expect(c).toContain("missing from the report");
  });
  it("accepts a well-formed verdict and tidies the note", () => {
    const raw = JSON.stringify({ verdict: "confirmed", note: `The report gives  no date ${LONG_DASH} only a condition.` });
    expect(parseCheck(raw)).toEqual({ verdict: "confirmed", note: "The report gives no date, only a condition.", model: CHECK_MODEL_NAME });
  });
  it("rejects unknown verdicts, empty notes and junk", () => {
    expect(parseCheck({ verdict: "maybe", note: "Something plausible here." })).toBeNull();
    expect(parseCheck({ verdict: "disputed", note: "" })).toBeNull();
    expect(parseCheck("not json")).toBeNull();
    expect(parseCheck(null)).toBeNull();
  });
});
