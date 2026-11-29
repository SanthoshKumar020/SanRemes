import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { buildReview } from "./daily-review";
import type { FeedItem } from "./activity-feed";

setLocale("en");

const NOW = new Date("2026-11-30T10:00:00").getTime();
const HOUR = 60 * 60_000;

const item = (over: Partial<FeedItem> = {}): FeedItem => ({
  id: `item-${Math.random()}`,
  kind: "done",
  at: NOW - HOUR,
  title: "Work",
  detail: "Ada",
  botName: "Ada",
  target: { type: "activity" },
  ...over,
});

describe("buildReview", () => {
  it("counts finished work, results, failures, needs and decisions from the feed lines", () => {
    const summary = buildReview([
      item({ id: "d1", kind: "done" }),
      item({ id: "d2", kind: "done" }),
      item({ id: "r1", kind: "result", title: "Report" }),
      item({ id: "f1", kind: "failed", title: "Search" }),
      item({ id: "n1", kind: "needs", title: "Ada is asking" }),
      item({ id: "a1", kind: "decision", decision: "approved" }),
      item({ id: "a2", kind: "decision", decision: "declined" }),
      item({ id: "c1", kind: "change" }),
    ], "day", NOW, { usd: 0.42, loaded: true });
    expect(summary.lines.map((line) => line.text)).toEqual([
      "2 tasks finished, most by Ada",
      "1 results saved",
      "1 runs failed",
      "1 things need you",
      "1 approved, 1 declined",
      "1 settings or access changes",
      "Spent $0.42",
    ]);
    expect(summary.empty).toBe(false);
    expect(summary.partial).toBe(false);
  });

  it("names the bot only when one bot did at least two of the finished tasks", () => {
    const summary = buildReview([
      item({ id: "d1", botName: "Ada" }),
      item({ id: "d2", botName: "Bo" }),
    ], "day", NOW);
    expect(summary.lines[0]?.text).toBe("2 tasks finished");
  });

  it("counts an open need however old it is, in both the daily and weekly review", () => {
    const oldNeed = item({ id: "n1", kind: "needs", at: NOW - 8 * 24 * HOUR });
    expect(buildReview([oldNeed], "week", NOW).lines.map((line) => line.text)).toEqual(["1 things need you"]);
    expect(buildReview([oldNeed], "day", NOW).lines.map((line) => line.text)).toEqual(["1 things need you"]);
  });

  it("leaves finished work from yesterday out of the daily review", () => {
    const summary = buildReview([item({ id: "d1", at: NOW - 26 * HOUR })], "day", NOW);
    expect(summary.empty).toBe(true);
    expect(summary.lines).toHaveLength(1);
  });

  it("says when nothing was spent and flags a missing admin log", () => {
    const summary = buildReview([item({ id: "d1" })], "day", NOW, { usd: 0, loaded: true }, false);
    expect(summary.lines.map((line) => line.text)).toContain("No spend recorded");
    expect(summary.partial).toBe(true);
  });

  it("omits the spend line entirely when the ledger did not load", () => {
    const summary = buildReview([item({ id: "d1" })], "day", NOW, { usd: null, loaded: false });
    expect(summary.lines.map((line) => line.text)).toEqual(["1 tasks finished"]);
  });
});
