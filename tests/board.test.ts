import { describe, expect, it } from "vitest";
import { boardIdFromPath, cleanName, fleshColour, isBoardId, newBoardId, orderSlices, trend, weekLabel, weekOf, type Slice } from "../lib/board.ts";

const slice = (week: string, redness: number): Slice => ({
  week, report: "r", analysis: { redness, claimed: "green", headline: { title: "t", quote: "", detail: "" }, others: [], honest: "h" },
});

describe("weeks", () => {
  it("finds the Monday of the week, treating Sunday as the end", () => {
    expect(weekOf(new Date("2026-12-08T10:00:00Z"))).toBe("2026-12-07"); // Tuesday
    expect(weekOf(new Date("2026-12-13T23:00:00Z"))).toBe("2026-12-07"); // Sunday
    expect(weekOf(new Date("2026-12-07T00:00:00Z"))).toBe("2026-12-07"); // Monday
  });
  it("labels a week", () => {
    expect(weekLabel("2026-12-07")).toBe("w/c 7 Dec");
  });
});

describe("board ids and names", () => {
  it("makes ids the validator accepts", () => {
    for (let i = 0; i < 50; i++) expect(isBoardId(newBoardId())).toBe(true);
    expect(isBoardId("demo")).toBe(true);
    expect(isBoardId("../etc/passwd")).toBe(false);
    expect(isBoardId("ABCDEFGHJKMN")).toBe(false);
  });
  it("reads the board id from the path, including the demo board", () => {
    expect(boardIdFromPath("/api/boards")).toEqual({ id: undefined });
    expect(boardIdFromPath("/api/boards/")).toEqual({ id: undefined });
    expect(boardIdFromPath("/api/boards/demo")).toEqual({ id: "demo" });
    expect(boardIdFromPath("/api/boards/q3gkdbzjzk5a/")).toEqual({ id: "q3gkdbzjzk5a" });
    expect(isBoardId(boardIdFromPath("/api/boards/..%2Fx")!.id!)).toBe(false);
  });
  it("refuses paths that are not exactly a board route", () => {
    expect(boardIdFromPath("/api/boards/demo/index.html")).toBeNull();
    expect(boardIdFromPath("/api/boardsx")).toBeNull();
  });
  it("cleans names and falls back", () => {
    expect(cleanName("  <b>Payments</b>   squad ", "x")).toBe("bPayments/b squad");
    expect(cleanName("", "Our team")).toBe("Our team");
    expect(cleanName(null, "Our team")).toBe("Our team");
    expect(cleanName("x".repeat(100), "y")).toHaveLength(60);
  });
});

describe("row", () => {
  it("orders oldest first and keeps the newest slice per week", () => {
    const a = slice("2026-11-02", 10), b = slice("2026-10-26", 5), c = slice("2026-11-02", 40);
    expect(orderSlices([a, b, c]).map((s) => s.analysis.redness)).toEqual([5, 40]);
  });
  it("describes the trend", () => {
    expect(trend([slice("2026-10-26", 10), slice("2026-11-02", 70)])).toEqual({ direction: "redder", change: 60 });
    expect(trend([slice("2026-10-26", 70), slice("2026-11-02", 20)]).direction).toBe("greener");
    expect(trend([slice("2026-10-26", 30), slice("2026-11-02", 35)]).direction).toBe("steady");
    expect(trend([slice("2026-10-26", 30)]).direction).toBe("steady");
  });
  it("maps redness to a flesh colour", () => {
    expect(fleshColour(0)).toBe("rgb(244, 239, 224)");
    expect(fleshColour(100)).toBe("rgb(216, 40, 58)");
    expect(fleshColour(500)).toBe(fleshColour(100));
  });
});
