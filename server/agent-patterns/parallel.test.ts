import { describe, expect, it } from "vitest";

import { fanOut } from "./parallel.ts";

describe("fanOut", () => {
  it("returns every value in input order", async () => {
    const summary = await fanOut([
      { id: "a", run: async () => "A" },
      { id: "b", run: async () => "B" },
    ]);
    expect(summary.results).toEqual([
      { id: "a", status: "fulfilled", value: "A" },
      { id: "b", status: "fulfilled", value: "B" },
    ]);
    expect(summary.succeeded).toBe(2);
    expect(summary.failed).toBe(0);
  });

  it("keeps the other results when one task rejects", async () => {
    const summary = await fanOut([
      { id: "a", run: async () => "A" },
      { id: "b", run: async () => {
        throw new Error("boom");
      } },
      { id: "c", run: async () => "C" },
    ]);
    expect(summary.results[1]).toEqual({ id: "b", status: "rejected", error: "boom" });
    expect(summary.results[2]?.status).toBe("fulfilled");
    expect(summary.succeeded).toBe(2);
    expect(summary.failed).toBe(1);
  });

  it("marks a task timed out instead of waiting forever", async () => {
    const summary = await fanOut([
      { id: "slow", run: () => new Promise<string>(() => {}), timeoutMs: 10 },
      { id: "fast", run: async () => "done" },
    ]);
    expect(summary.results[0]?.status).toBe("timeout");
    expect(summary.results[1]).toEqual({ id: "fast", status: "fulfilled", value: "done" });
  });

  it("respects the concurrency cap", async () => {
    let active = 0;
    let peak = 0;
    const task = (id: string) => ({
      id,
      run: async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 15));
        active -= 1;
        return id;
      },
    });
    const summary = await fanOut([task("a"), task("b"), task("c"), task("d")], { concurrency: 2 });
    expect(peak).toBeLessThanOrEqual(2);
    expect(summary.succeeded).toBe(4);
  });

  it("handles an empty task list", async () => {
    await expect(fanOut([])).resolves.toEqual({ results: [], succeeded: 0, failed: 0 });
  });
});
