import { describe, expect, it } from "vitest";
import { summarizeCostDashboard } from "./CostDashboard";
import type { UsageGroup } from "../UsageSection";

const group = (key: string, label: string, costUsd: number | null, turns: number, input = 1_000, output = 200): UsageGroup =>
  ({ key, label, turns, input, output, cachedInput: 0, costUsd, barTokens: input + output });
const TODAY = new Date(Date.UTC(2026, 10, 28));

const days = [
  group("day:2026-11-26", "2026-11-26", 0.2, 2),
  group("day:2026-11-27", "2026-11-27", 0.4, 5),
  group("day:2026-11-28", "2026-11-28", 0.1, 1),
];
const bots = [
  group("bot:scout", "Scout", 0.5, 6),
  group("bot:eli", "Eli", 0.3, 2),
];
const departments = [
  group("department:Work", "Work", 0.6, 6),
  group("department:", "", 0.2, 2),
];
const channels = [
  group("channel:api", "api", 0.6, 6),
  group("channel:desktop", "desktop", 0.2, 2),
];

describe("summarizeCostDashboard", () => {
  it("reads yesterday, its change on the day before, and the period's top bot", () => {
    const model = summarizeCostDashboard({ days, bots, departments, channels }, TODAY);
    expect(model.yesterday).toEqual({ date: "2026-11-27", costUsd: 0.4, turns: 5 });
    expect(model.yesterdayChange).toBeCloseTo(1);
    expect(model.topBot?.label).toBe("Scout");
    expect(model.topBotShare).toBeCloseTo(0.625);
    expect(model.totalCost).toBeCloseTo(0.8);
    expect(model.totalTurns).toBe(8);
    expect(model.days.map((day) => day.date)).toEqual(["2026-11-26", "2026-11-27", "2026-11-28"]);
  });

  it("says yesterday had no spend when its day is missing, and no change when the day before cost nothing", () => {
    const model = summarizeCostDashboard({
      days: [group("day:2026-11-28", "2026-11-28", 0.1, 1)],
      bots, departments, channels,
    }, TODAY);
    expect(model.yesterday).toBeNull();
    expect(model.yesterdayChange).toBeNull();
  });

  it("flags when no System is recorded, and keeps the channel split raw for the component to label", () => {
    const model = summarizeCostDashboard({
      days, bots,
      departments: [group("department:", "", 0.8, 8)],
      channels,
    }, TODAY);
    expect(model.hasSystem).toBe(false);
    expect(model.channels.map((channel) => channel.label)).toEqual(["api", "desktop"]);
    expect(summarizeCostDashboard({ days, bots, departments, channels }, TODAY).hasSystem).toBe(true);
  });

  it("reports no spend at all as an empty model", () => {
    const model = summarizeCostDashboard({ days: [], bots: [], departments: [], channels: [] }, TODAY);
    expect(model.totalTurns).toBe(0);
    expect(model.topBot).toBeNull();
    expect(model.days).toEqual([]);
  });
});
