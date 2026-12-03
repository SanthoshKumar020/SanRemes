import { describe, expect, it } from "vitest";

import { BENCH_TASK_IDS, renderMarkdown, runBench, summarize } from "./bench.ts";

describe("summarize", () => {
  it("reports median, p95, min and max", () => {
    expect(summarize([3, 1, 2])).toEqual({ median: 2, p95: 3, min: 1, max: 3 });
    expect(summarize([10])).toEqual({ median: 10, p95: 10, min: 10, max: 10 });
  });
});

describe("runBench", () => {
  it("runs the same four tasks in the same order, with the fixture counts", async () => {
    const report = await runBench({ iterations: 2, driverMs: 0, commit: "test" });
    expect(report.meta.mode).toBe("fixture");
    expect(report.meta.iterations).toBe(2);
    expect(report.meta.commit).toBe("test");
    expect(report.tasks.map((task) => task.id)).toEqual(BENCH_TASK_IDS);
    expect(BENCH_TASK_IDS).toEqual(["turn-open-click-type", "turn-stop-on-error", "observe-frames", "ground-targets"]);

    const turn = report.tasks[0]!;
    expect(turn.counts).toMatchObject({ calls: 5, results: 5, screenshots: 1, gateDecisions: 5, stopped: 0 });
    expect(turn.wallMs.median).toBeGreaterThanOrEqual(0);
    expect(turn.modelCostUsd).toBeNull();
    expect(turn.modelTokens).toBeNull();

    const error = report.tasks[1]!;
    expect(error.counts).toMatchObject({ calls: 4, results: 4, screenshots: 1, stopped: 1 });
    expect(error.counts.gateDecisions).toBe(4);

    const observe = report.tasks[2]!;
    expect(observe.counts).toMatchObject({ frames: 7, screenshotsCaptured: 7, screenshotsSentToModel: 3, computerActions: 3 });
    expect(observe.agentMs).toBeNull();
    expect(observe.envMs).toBeNull();

    const ground = report.tasks[3]!;
    expect(ground.counts).toEqual({ calls: 6 });
    expect(ground.envMs?.median).toBe(0);

    expect(report.totals.wallMsMedian).toBeGreaterThan(0);
    expect(report.totals.agentMsMedian).not.toBeNull();
    expect(report.totals.envMsMedian).not.toBeNull();
  });

  it("simulated driver latency lands in environment time, not agent time", async () => {
    const report = await runBench({ iterations: 2, driverMs: 10, only: ["turn-open-click-type"] });
    const turn = report.tasks[0]!;
    expect(turn.envMs!.median).toBeGreaterThanOrEqual(40);
    expect(turn.agentMs!.median).toBeLessThan(turn.envMs!.median);
  });

  it("runs a subset with --only, and rejects an unknown task id", async () => {
    const report = await runBench({ iterations: 1, driverMs: 0, only: ["observe-frames"] });
    expect(report.tasks.map((task) => task.id)).toEqual(["observe-frames"]);
    await expect(runBench({ only: ["no-such-task"] })).rejects.toThrow("no tasks selected");
  });
});

describe("renderMarkdown", () => {
  it("names every task and the full-pass total", async () => {
    const report = await runBench({ iterations: 1, driverMs: 0, commit: "test" });
    const markdown = renderMarkdown(report);
    for (const task of report.tasks) expect(markdown).toContain(task.name);
    expect(markdown).toContain(`One full pass (sum of wall medians): ${report.totals.wallMsMedian} ms.`);
    expect(markdown).toContain("mode: fixture");
  });
});
