import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  containsCheck,
  joustReceipts,
  minLengthCheck,
  noPlaceholderCheck,
  notContainsCheck,
  parsesJsonCheck,
  runJoust,
  type JoustEntry,
} from "./joust.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-joust-"));
}

function entry(name: string, text: string, costUsd: number | null = 0): JoustEntry {
  return { name, run: async () => ({ text, costUsd }) };
}

describe("runJoust", () => {
  it("keeps the highest-scoring output and names every score", async () => {
    const dir = tempDir();
    try {
      const receipt = await runJoust({
        id: "joust-1",
        task: "write the greeting",
        entries: [entry("a", "hi"), entry("b", "hello world, welcome")],
        checks: [containsCheck("hello"), minLengthCheck(10)],
      }, dir);
      expect(receipt?.winner).toBe("b");
      expect(receipt?.kept).toBe("hello world, welcome");
      expect(receipt?.scores).toHaveLength(2);
      expect(receipt?.scores.find((score) => score.entry === "b")).toMatchObject({ score: 2 });
      expect(receipt?.scores.find((score) => score.entry === "a")).toMatchObject({ score: 0 });
      expect(joustReceipts(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("breaks a score tie on latency, then on entry order", async () => {
    const dir = tempDir();
    try {
      let clock = 0;
      const slow: JoustEntry = { name: "slow", run: async () => { clock += 100; return { text: "hello", costUsd: 0 }; } };
      const fast: JoustEntry = { name: "fast", run: async () => ({ text: "hello", costUsd: 0 }) };
      const receipt = await runJoust({
        id: "joust-2", task: "say hello",
        entries: [slow, fast], checks: [containsCheck("hello")], now: () => clock,
      }, dir);
      expect(receipt?.winner).toBe("fast");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("scores a throwing helper zero and keeps the other entry", async () => {
    const dir = tempDir();
    try {
      const broken: JoustEntry = { name: "broken", run: async () => { throw new Error("boom"); } };
      const receipt = await runJoust({
        id: "joust-3", task: "say hello",
        entries: [broken, entry("good", "hello there")], checks: [containsCheck("hello")],
      }, dir);
      expect(receipt?.winner).toBe("good");
      expect(receipt?.scores.find((score) => score.entry === "broken")).toMatchObject({ score: 0, output: "" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps nothing when every entry scores zero", async () => {
    const dir = tempDir();
    try {
      const receipt = await runJoust({
        id: "joust-4", task: "say hello",
        entries: [entry("a", "goodbye")], checks: [containsCheck("hello")],
      }, dir);
      expect(receipt?.winner).toBeNull();
      expect(receipt?.kept).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses an unusable race", async () => {
    const dir = tempDir();
    try {
      const base = { id: "joust-5", task: "say hello", entries: [entry("a", "hello")], checks: [containsCheck("hello")] };
      expect(await runJoust({ ...base, entries: [] }, dir)).toBeNull();
      expect(await runJoust({ ...base, checks: [] }, dir)).toBeNull();
      expect(await runJoust({ ...base, task: "" }, dir)).toBeNull();
      expect(joustReceipts(dir)).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("built-in checks", () => {
  it("judges JSON, exclusion, and placeholder text", () => {
    expect(parsesJsonCheck().test('{"a":1}')).toBe(true);
    expect(parsesJsonCheck().test("not json")).toBe(false);
    expect(notContainsCheck("secret").test("nothing here")).toBe(true);
    expect(notContainsCheck("secret").test("the secret is out")).toBe(false);
    expect(noPlaceholderCheck().test("TODO: finish this")).toBe(false);
    expect(noPlaceholderCheck().test("lorem ipsum dolor")).toBe(false);
    expect(noPlaceholderCheck().test("done, all steps complete")).toBe(true);
  });
});
