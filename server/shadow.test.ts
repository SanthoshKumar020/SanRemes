import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  answerAgreement,
  differenceOf,
  runShadow,
  runShadowLive,
  shadowRuns,
  summarizeShadowRuns,
  type ShadowCallable,
} from "./shadow.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-shadow-"));
}

function fixed(text: string, costUsd: number | null = 0): ShadowCallable {
  return async () => ({ text, costUsd });
}

describe("answerAgreement", () => {
  it("scores identical answers 1, disjoint answers 0, and partial overlap between", () => {
    expect(answerAgreement("the cat sat", "the cat sat")).toBe(1);
    expect(answerAgreement("the cat sat", "dogs bark loudly")).toBe(0);
    const partial = answerAgreement("the cat sat on the mat", "the cat sat on the rug");
    expect(partial).toBeGreaterThan(0.5);
    expect(partial).toBeLessThan(1);
    expect(answerAgreement("", "")).toBe(1);
    expect(answerAgreement("", "something")).toBe(0);
  });

  it("ignores case and punctuation when comparing", () => {
    expect(answerAgreement("Hello, World!", "hello world")).toBe(1);
  });
});

describe("differenceOf", () => {
  it("labels 1 identical, 0.7 and above same, below different", () => {
    expect(differenceOf(1)).toBe("identical");
    expect(differenceOf(0.7)).toBe("same");
    expect(differenceOf(0.69)).toBe("different");
  });
});

describe("runShadow", () => {
  it("records both answers, both costs, both latencies, and the agreement", async () => {
    const dir = tempDir();
    try {
      let clock = 1000;
      const run = await runShadow({
        id: "shadow-1",
        prompt: "what is 2 + 2?",
        modelA: "model-a",
        modelB: "model-b",
        callA: fixed("four", 0.001),
        callB: fixed("4", 0.002),
        live: false,
        now: () => (clock += 50),
      }, dir);
      expect(run).toMatchObject({
        modelA: "model-a",
        modelB: "model-b",
        answerA: "four",
        answerB: "4",
        costAUsd: 0.001,
        costBUsd: 0.002,
        difference: "different",
        live: false,
      });
      expect(run!.agreement).toBe(0);
      expect(run!.latencyMsA).toBeGreaterThanOrEqual(0);
      expect(run!.latencyMsB).toBeGreaterThanOrEqual(0);
      expect(shadowRuns(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("marks identical fixture answers identical and summarises a set of runs", async () => {
    const dir = tempDir();
    try {
      const a = await runShadow({
        id: "shadow-2", prompt: "say hi", modelA: "a", modelB: "b",
        callA: fixed("hello there"), callB: fixed("hello there"), live: false,
      }, dir);
      expect(a?.difference).toBe("identical");
      const report = summarizeShadowRuns(shadowRuns(dir));
      expect(report).toMatchObject({ identical: 1, same: 0, different: 0, totalCostAUsd: 0, totalCostBUsd: 0 });
      expect(report.meanAgreement).toBe(1);
      expect(summarizeShadowRuns([])).toMatchObject({ meanAgreement: null, identical: 0 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps an unpriced model unpriced in the totals instead of inventing $0", async () => {
    const dir = tempDir();
    try {
      await runShadow({
        id: "shadow-3", prompt: "say hi", modelA: "free-a", modelB: "free-b",
        callA: fixed("hello", null), callB: fixed("hello", null), live: false,
      }, dir);
      const report = summarizeShadowRuns(shadowRuns(dir));
      expect(report.totalCostAUsd).toBeNull();
      expect(report.totalCostBUsd).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses an unusable id or empty prompt", async () => {
    const dir = tempDir();
    try {
      expect(await runShadow({
        id: "", prompt: "hi", modelA: "a", modelB: "b",
        callA: fixed("hi"), callB: fixed("hi"), live: false,
      }, dir)).toBeNull();
      expect(await runShadow({
        id: "x", prompt: "", modelA: "a", modelB: "b",
        callA: fixed("hi"), callB: fixed("hi"), live: false,
      }, dir)).toBeNull();
      expect(shadowRuns(dir)).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("runShadowLive", () => {
  it("refuses without the flag and runs with it", async () => {
    const dir = tempDir();
    try {
      const input = {
        id: "shadow-live", prompt: "say hi", modelA: "a", modelB: "b",
        callA: fixed("hello"), callB: fixed("hello"),
      };
      expect(await runShadowLive(input, {}, dir)).toBeNull();
      expect(shadowRuns(dir)).toHaveLength(0);
      const run = await runShadowLive(input, { SANREMES_SHADOW_LIVE: "1" }, dir);
      expect(run?.live).toBe(true);
      expect(shadowRuns(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
