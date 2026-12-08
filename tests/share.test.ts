import { describe, expect, it } from "vitest";
import { type Analysis } from "../lib/analysis.ts";
import { slackText } from "../site/src/share.ts";

const analysis: Analysis = {
  redness: 82,
  claimed: "green",
  headline: { title: "Performance testing has no date", quote: "once the environment is ready", detail: "No date." },
  others: [],
  honest: "We are amber: performance testing has no date, so 18 Dec is at risk.",
  check: { verdict: "confirmed", note: "The report gives a condition, not a date.", model: "Gemini 3.8 Flash" },
};
const input = { lot: ["Fernhill Payments", "Checkout rebuild, w/c 7 Dec"] as [string, string], analysis, sample: true, url: "https://example.test" };

describe("copy for Slack", () => {
  it("leads with the grade and the reading, quotes the phrase, and ends with the honest sentence and a link", () => {
    const lines = slackText(input).split("\n");
    expect(lines[0]).toBe("*Fernhill Payments, Checkout rebuild, w/c 7 Dec*: reported green, reads 82% red inside.");
    expect(lines[1]).toBe("*Sharpest hidden risk:* Performance testing has no date");
    expect(lines[2]).toBe('> Hidden in "once the environment is ready"');
    expect(lines[3]).toContain("*Honest version:* We are amber");
    expect(lines[4]).toBe("_Second reading by Gemini 3.8 Flash: confirmed. The report gives a condition, not a date._");
    expect(lines[5]).toBe("Cut open with Red Inside: https://example.test");
  });
  it("leaves the second reading out when it did not run, and says when a risk has no phrase", () => {
    const text = slackText({ ...input, analysis: { ...analysis, check: null, headline: { ...analysis.headline, quote: "" } } });
    expect(text).not.toContain("Second reading");
    expect(text).toContain("> Not in the report at all");
  });
});
