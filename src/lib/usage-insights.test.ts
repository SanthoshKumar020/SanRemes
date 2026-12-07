import { describe, expect, it } from "vitest";

import { summarizeUsage } from "./usage-insights";

const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

describe("summarizeUsage", () => {
  it("totals per bot and per day from tracked runs only", () => {
    const summary = summarizeUsage([
      {
        id: "bot-a", name: "Ada",
        tasks: [
          { createdAt: NOW, usage: { input: 100, output: 50, costUsd: 0.02, turns: 2 } },
          { createdAt: NOW - DAY, usage: { input: 200, output: 0, costUsd: null, turns: 1 } },
        ],
      },
      { id: "bot-b", name: "Bo", tasks: [{ createdAt: NOW - 30 * DAY, usage: { input: 999, output: 999, costUsd: 9, turns: 9 } }] },
    ], NOW);
    expect(summary.tasks).toBe(3);
    expect(summary.turns).toBe(12);
    expect(summary.input).toBe(1299);
    expect(summary.costUsd).toBeCloseTo(9.02);
    expect(summary.perBot.map((row) => row.botId)).toEqual(["bot-b", "bot-a"]);
    expect(summary.perBot[1]?.costUsd).toBeCloseTo(0.02);
    expect(summary.perDay).toHaveLength(2);
    expect(summary.perDay[0]?.tasks).toBe(1);
  });

  it("reports no cost when no run reported one, and drops empty bots", () => {
    const summary = summarizeUsage([
      { id: "bot-a", name: "Ada", tasks: [{ createdAt: NOW, usage: { input: 10, output: 5, costUsd: null, turns: 1 } }] },
      { id: "bot-b", name: "Bo", tasks: [] },
    ], NOW);
    expect(summary.costUsd).toBeNull();
    expect(summary.perBot).toHaveLength(1);
    expect(summary.perBot[0]?.costUsd).toBeNull();
  });

  it("totals compression savings across runs, and zero when none saved", () => {
    const summary = summarizeUsage([
      {
        id: "bot-a", name: "Ada",
        tasks: [
          { createdAt: NOW, usage: { input: 100, output: 50, costUsd: null, turns: 1, tokensSaved: 400 } },
          { createdAt: NOW, usage: { input: 200, output: 0, costUsd: null, turns: 1 } },
        ],
      },
      { id: "bot-b", name: "Bo", tasks: [{ createdAt: NOW, usage: { input: 50, output: 0, costUsd: null, turns: 1, tokensSaved: 100 } }] },
    ], NOW);
    expect(summary.tokensSaved).toBe(500);
    expect(summarizeUsage([], NOW).tokensSaved).toBe(0);
  });

  it("is empty with no bots", () => {
    const summary = summarizeUsage([], NOW);
    expect(summary).toEqual({ tasks: 0, turns: 0, input: 0, output: 0, tokensSaved: 0, costUsd: null, latest: null, perBot: [], perDay: [] });
  });

  it("names the most recent run with usage, and none when no run reported any", () => {
    const summary = summarizeUsage([
      {
        id: "bot-a", name: "Ada",
        tasks: [
          { createdAt: NOW - DAY, usage: { input: 100, output: 50, costUsd: 0.02, turns: 2 } },
          { createdAt: NOW, usage: { input: 200, output: 0, costUsd: null, turns: 1 } },
        ],
      },
      { id: "bot-b", name: "Bo", tasks: [{ createdAt: NOW - 30 * DAY, usage: { input: 999, output: 999, costUsd: 9, turns: 9 } }] },
    ], NOW);
    expect(summary.latest).toEqual({ botName: "Ada", createdAt: NOW, input: 200, output: 0, costUsd: null, turns: 1 });
    const withoutUsage = summarizeUsage([
      { id: "bot-a", name: "Ada", tasks: [{ createdAt: NOW }] },
    ], NOW);
    expect(withoutUsage.latest).toBeNull();
  });
});
