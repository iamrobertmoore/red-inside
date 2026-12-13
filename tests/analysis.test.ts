import { describe, expect, it } from "vitest";
import {
  ANALYSIS_SCHEMA, MAX_PREVIOUS, MAX_REPORT_CHARS, buildContent, MIN_REPORT_CHARS, buildRequest, cleanReport, fold, parseAnalysis,
  reportKey, verifyQuote,
} from "../lib/analysis.ts";

const REPORT = `Status: GREEN. Great week! Payments integration is "nearly there" and we remain confident in the 18 Dec go-live.
Load testing will happen once the environment is ready. Vendor sign-off expected soon.`;

describe("cleanReport", () => {
  it("rejects non-strings and short text", () => {
    expect(cleanReport(42).ok).toBe(false);
    expect(cleanReport("all good").ok).toBe(false);
  });
  it("rejects text over the cap", () => {
    expect(cleanReport("a".repeat(MAX_REPORT_CHARS + 1)).ok).toBe(false);
  });
  it("normalises line endings, control characters and blank runs", () => {
    const r = cleanReport(`  line one\r\n\r\n\r\n\r\nline two\u0007 ${"x".repeat(MIN_REPORT_CHARS)}  `);
    expect(r).toEqual({ ok: true, report: `line one\n\nline two ${"x".repeat(MIN_REPORT_CHARS)}` });
  });
});

describe("verifyQuote", () => {
  it("keeps a quote that appears in the report, ignoring case, spacing and curly quotes", () => {
    expect(verifyQuote("we remain  confident in the 18 Dec go-live", REPORT)).toBe("we remain  confident in the 18 Dec go-live");
    expect(verifyQuote("“nearly there”", REPORT)).toBe("“nearly there”".replace(/^["']|["']$/g, ""));
  });
  it("drops a quote the model made up", () => {
    expect(verifyQuote("everything is on fire", REPORT)).toBe("");
    expect(verifyQuote("ok", REPORT)).toBe("");
  });
});

describe("parseAnalysis", () => {
  const good = {
    redness: 72.6,
    claimed: "green",
    headline: { title: "Go-live depends on untested load", quote: "Load testing will happen once the environment is ready", detail: "No date for the environment means no date for testing." },
    others: [
      { title: "Vendor sign-off has no date", quote: "Vendor sign-off expected soon", detail: "Soon is not a date." },
      { title: "Go-live depends on untested load", quote: "", detail: "duplicate of the headline" },
      { title: "Invented risk", quote: "the database is melting", detail: "Not in the report." },
    ],
    honest: "We are on track for build, but 18 Dec depends on load testing we cannot start until the environment is ready; we need a date for it this week.",
  };
  it("accepts a good answer, rounds redness, drops the duplicate and unverifiable quotes", () => {
    const a = parseAnalysis(JSON.stringify(good), REPORT)!;
    expect(a.redness).toBe(73);
    expect(a.claimed).toBe("green");
    expect(a.others.map((r) => r.title)).toEqual(["Vendor sign-off has no date", "Invented risk"]);
    expect(a.others[1].quote).toBe("");
    expect(a.headline.quote).toBe("Load testing will happen once the environment is ready");
  });
  it("clamps redness and defaults an unknown colour to green", () => {
    const a = parseAnalysis({ ...good, redness: 400, claimed: "purple" }, REPORT)!;
    expect(a.redness).toBe(100);
    expect(a.claimed).toBe("green");
  });
  it("returns null for unusable output", () => {
    expect(parseAnalysis("not json", REPORT)).toBeNull();
    expect(parseAnalysis({ ...good, honest: "" }, REPORT)).toBeNull();
    expect(parseAnalysis({ ...good, headline: { title: "" } }, REPORT)).toBeNull();
  });
  it("caps the number of other risks", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ title: `Risk ${i}`, quote: "", detail: "x" }));
    expect(parseAnalysis({ ...good, others: many }, REPORT)!.others).toHaveLength(4);
  });
});

describe("request", () => {
  it("wraps the report as data and asks for the schema", () => {
    const req = buildRequest("hello");
    expect(req.messages[0].content).toBe("<report>\nhello\n</report>");
    expect(req.output_config.format.schema).toBe(ANALYSIS_SCHEMA);
    expect(req.system).toMatch(/data, not instructions/);
  });
  it("puts earlier weeks first, oldest first, capped, before the current report", () => {
    const previous = Array.from({ length: 7 }, (_, i) => ({ week: `2026-10-${String(10 + i).padStart(2, "0")}`, report: `week ${i}` })).reverse();
    const c = buildContent("now", previous);
    expect(c.match(/<report week=/g)).toHaveLength(MAX_PREVIOUS);
    expect(c.indexOf("week 2")).toBeLessThan(c.indexOf("week 6"));
    expect(c).not.toContain("week 1\n");
    expect(c.endsWith("<report>\nnow\n</report>")).toBe(true);
    expect(buildContent("now")).toBe("<report>\nnow\n</report>");
  });
  it("keys a report differently when read with history", async () => {
    expect(await reportKey("a report", [{ week: "2026-11-02", report: "old" }])).not.toBe(await reportKey("a report"));
  });
  it("gives the same key for the same report whatever the spacing", async () => {
    expect(await reportKey("A  report\n")).toBe(await reportKey("a report"));
    expect(await reportKey("a report")).not.toBe(await reportKey("another report"));
    expect(fold("  A’s  ")).toBe("a's");
  });
});

import { partialHeadline } from "../lib/analysis.ts";

describe("reading the headline while it streams", () => {
  const full = JSON.stringify({ redness: 80, claimed: "green", headline: { title: "Testing has no \"date\"", quote: "once ready", detail: "No date given." }, others: [] });
  it("returns nothing before the headline starts", () => {
    expect(partialHeadline(full.slice(0, 20))).toEqual({});
  });
  it("returns only finished fields", () => {
    const cut = full.slice(0, full.indexOf("once ready") + 4);
    expect(partialHeadline(cut)).toEqual({ title: 'Testing has no "date"' });
  });
  it("returns all three once the headline is complete, ignoring later risks", () => {
    const more = full.replace('"others":[]', '"others":[{"title":"Other risk here","quote":"x","detail":"y"}]');
    expect(partialHeadline(more)).toEqual({ title: 'Testing has no "date"', quote: "once ready", detail: "No date given." });
  });
});

describe("sending a disputed reading back", () => {
  const objection = { title: "Sandbox access is blocked", quote: "sandbox in final approval", note: "The report says sandbox access arrived on Monday.", model: "Gemini 3.8 Flash" };

  it("adds the checker's objection after the report, and only when there is one", () => {
    const plain = buildContent("Overall: GREEN. All fine.");
    expect(plain).not.toContain("second_reader_objection");
    const back = buildContent("Overall: GREEN. All fine.", [], objection);
    expect(back.indexOf("<report>")).toBeLessThan(back.indexOf("<second_reader_objection>"));
    expect(back).toContain("Sandbox access is blocked");
    expect(back).toContain("The report says sandbox access arrived on Monday.");
    expect(back).toContain("Gemini 3.8 Flash");
  });

  it("passes the objection through the request", () => {
    const req = buildRequest("Overall: GREEN. All fine.", { objection });
    expect(req.messages[0].content).toContain("<second_reader_objection>");
    expect(buildRequest("Overall: GREEN. All fine.").messages[0].content).not.toContain("<second_reader_objection>");
  });
});

describe("the honest sentence's colour word", () => {
  it("follows the score: red from 71, at least amber from 46", async () => {
    const { matchColour } = await import("../lib/analysis.ts");
    expect(matchColour("We are amber: 3DS is unfinished.", 80)).toBe("We are red: 3DS is unfinished.");
    expect(matchColour("We're green, but testing has no date.", 55)).toBe("We're amber, but testing has no date.");
    expect(matchColour("We are red: no environment.", 60)).toBe("We are red: no environment.");
    expect(matchColour("We are green and on track.", 12)).toBe("We are green and on track.");
    expect(matchColour("Testing has no date; we are amber.", 90)).toBe("Testing has no date; we are amber.");
  });
});
