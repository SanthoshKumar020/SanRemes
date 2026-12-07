import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { countLines, inWriteScope, installedPackages, mixerCheck, mixerFor, newDependencyNames, resetMixerTurn, setMixer } from "./agent-mixer.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-mixer-"));
}

describe("inWriteScope", () => {
  it("matches **, * and ? globs against the path", () => {
    expect(inWriteScope("src/a/b.ts", ["src/**"])).toBe(true);
    expect(inWriteScope("test/a.ts", ["src/**"])).toBe(false);
    expect(inWriteScope("README.md", ["*.md"])).toBe(true);
    expect(inWriteScope("docs/x.md", ["*.md"])).toBe(false);
    expect(inWriteScope("docs/x.md", ["docs/**/*.md"])).toBe(true);
    expect(inWriteScope("a/b/c.txt", ["**"])).toBe(true);
    expect(inWriteScope("/src/a.ts", ["src/**"])).toBe(true);
  });
});

describe("installedPackages", () => {
  it("names what an install adds and ignores a bare install", () => {
    expect(installedPackages("npm install lodash")).toEqual(["lodash"]);
    expect(installedPackages("npm i lodash@^4.0.0 express")).toEqual(["lodash", "express"]);
    expect(installedPackages("pnpm add -D vitest")).toEqual(["vitest"]);
    expect(installedPackages("pip install requests==2.31")).toEqual(["requests"]);
    expect(installedPackages("npm install")).toBeNull();
    expect(installedPackages("npm run build")).toBeNull();
    expect(installedPackages("echo hi && npm install foo")).toEqual(["foo"]);
  });
});

describe("newDependencyNames", () => {
  it("diffs package.json dependency keys against the previous contents", () => {
    const before = JSON.stringify({ dependencies: { react: "^18.0.0" } });
    const after = JSON.stringify({ dependencies: { react: "^18.0.0", lodash: "^4.0.0" }, devDependencies: { vitest: "^1.0.0" } });
    expect(newDependencyNames(after, before, undefined)).toEqual(["lodash", "vitest"]);
    expect(newDependencyNames(before, before, undefined)).toEqual([]);
    expect(newDependencyNames(after, undefined, undefined)).toEqual([]);
    expect(newDependencyNames("not json", before, undefined)).toEqual([]);
  });
});

describe("mixerCheck", () => {
  it("passes everything by default and ignores non-write tools", () => {
    const dir = tempDir();
    try {
      expect(mixerFor("bot-a", dir).editsAllowed).toBe(true);
      expect(mixerCheck({ botId: "bot-a", threadId: "t1", tool: "read_file", args: { path: "a.txt" } }, dir)).toBeNull();
      expect(mixerCheck({ botId: "bot-a", threadId: "t1", tool: "vm_exec", args: { command: "ls" } }, dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("denies when edits are off, naming the edits dial", () => {
    const dir = tempDir();
    try {
      expect(setMixer("bot-a", { editsAllowed: false }, dir)).toBe(true);
      const result = mixerCheck({ botId: "bot-a", threadId: "t1", tool: "write_file", args: { path: "a.txt", content: "x" } }, dir);
      expect(result?.dial).toBe("edits");
      expect(result?.verdict).toBe("deny");
      expect(mixerCheck({ botId: "bot-a", threadId: "t1", tool: "read_file", args: {} }, dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("denies writes outside the scope globs, naming the write-scope dial", () => {
    const dir = tempDir();
    try {
      expect(setMixer("bot-a", { writeScope: ["src/**"] }, dir)).toBe(true);
      expect(mixerCheck({ botId: "bot-a", threadId: "t1", tool: "write_file", args: { path: "src/a.ts", content: "x" } }, dir)).toBeNull();
      const result = mixerCheck({ botId: "bot-a", threadId: "t1", tool: "write_file", args: { path: "scripts/a.mjs", content: "x" } }, dir);
      expect(result?.dial).toBe("write-scope");
      expect(result?.reason).toContain("src/**");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("enforces the per-turn line budget and resets it on a new turn", () => {
    const dir = tempDir();
    try {
      expect(setMixer("bot-a", { lineBudgetPerTurn: 10 }, dir)).toBe(true);
      expect(countLines("a\nb\nc")).toBe(3);
      expect(countLines("a\nb\n")).toBe(2);
      expect(countLines("")).toBe(0);
      const six = "1\n2\n3\n4\n5\n6";
      const five = "1\n2\n3\n4\n5";
      expect(mixerCheck({ botId: "bot-a", threadId: "t-budget", tool: "write_file", args: { path: "a.ts", content: six } }, dir)).toBeNull();
      const over = mixerCheck({ botId: "bot-a", threadId: "t-budget", tool: "write_file", args: { path: "b.ts", content: five } }, dir);
      expect(over?.dial).toBe("line-budget");
      expect(over?.reason).toContain("11");
      expect(mixerCheck({ botId: "bot-a", threadId: "t-budget", tool: "write_file", args: { path: "b.ts", content: "1\n2\n3\n4" } }, dir)).toBeNull();
      resetMixerTurn("t-budget");
      expect(mixerCheck({ botId: "bot-a", threadId: "t-budget", tool: "write_file", args: { path: "b.ts", content: six } }, dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("applies the new-dependency policy to installs and package.json writes", () => {
    const dir = tempDir();
    try {
      expect(setMixer("bot-a", { newDependencies: "deny" }, dir)).toBe(true);
      const denied = mixerCheck({ botId: "bot-a", threadId: "t1", tool: "vm_exec", args: { command: "npm install lodash" } }, dir);
      expect(denied?.dial).toBe("new-dependencies");
      expect(denied?.verdict).toBe("deny");
      expect(mixerCheck({ botId: "bot-a", threadId: "t1", tool: "vm_exec", args: { command: "npm install" } }, dir)).toBeNull();
      expect(setMixer("bot-a", { newDependencies: "ask" }, dir)).toBe(true);
      const asked = mixerCheck({ botId: "bot-a", threadId: "t1", tool: "vm_exec", args: { command: "pnpm add vitest" } }, dir);
      expect(asked?.verdict).toBe("ask");
      const before = JSON.stringify({ dependencies: { react: "^18.0.0" } });
      const after = JSON.stringify({ dependencies: { react: "^18.0.0", lodash: "^4.0.0" } });
      const pkg = mixerCheck({ botId: "bot-a", threadId: "t1", tool: "write_file", args: { path: "package.json", content: after }, previousContent: before }, dir);
      expect(pkg?.dial).toBe("new-dependencies");
      expect(pkg?.verdict).toBe("ask");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("checks shared-computer file actions the same way direct writes are checked", () => {
    const dir = tempDir();
    try {
      expect(setMixer("bot-a", { editsAllowed: false }, dir)).toBe(true);
      const result = mixerCheck({ botId: "bot-a", threadId: "t1", tool: "shared_computer", args: { action: "write_file", path: "a.txt", content: "x" } }, dir);
      expect(result?.dial).toBe("edits");
      expect(mixerCheck({ botId: "bot-a", threadId: "t1", tool: "shared_computer", args: { action: "read_file", path: "a.txt" } }, dir)).toBeNull();
      expect(setMixer("", { editsAllowed: false }, dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
