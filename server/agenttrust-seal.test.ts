import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { sealContents, sealFile, verifyFile } from "./agenttrust-seal.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-seal-"));
}

describe("sealContents", () => {
  it("is deterministic for the same bytes and differs for different bytes", () => {
    const dir = tempDir();
    try {
      const first = sealContents("handoff: do the migration", dir);
      const second = sealContents("handoff: do the migration", dir);
      expect(first).not.toBeNull();
      expect(first).toEqual(second);
      expect(sealContents("handoff: do something else", dir)?.hash).not.toBe(first!.hash);
      expect(sealContents("handoff: do the migration", dir)?.signature).toBe(first!.signature);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("creates the machine key once, 0600, and reuses it", () => {
    const dir = tempDir();
    try {
      expect(sealContents("x", dir)).not.toBeNull();
      const keyPath = join(dir, "agenttrust-key");
      const first = readFileSync(keyPath, "utf8");
      expect(first.trim()).toMatch(/^[a-f0-9]{64}$/u);
      expect(sealContents("y", dir)).not.toBeNull();
      expect(readFileSync(keyPath, "utf8")).toBe(first);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("sealFile and verifyFile", () => {
  it("verifies an untouched file and fails a changed one", () => {
    const dir = tempDir();
    try {
      const file = join(dir, "handoff.md");
      writeFileSync(file, "# Handoff\n\nMigrate the users table.\n");
      expect(sealFile(file, dir)).not.toBeNull();
      expect(verifyFile(file, dir)).toEqual({ valid: true, reason: null });
      writeFileSync(file, "# Handoff\n\nMigrate the users table and drop it.\n");
      expect(verifyFile(file, dir)).toEqual({ valid: false, reason: "hash mismatch" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails a forged signature and a missing seal", () => {
    const dir = tempDir();
    try {
      const file = join(dir, "handoff.md");
      writeFileSync(file, "do the thing");
      const seal = sealFile(file, dir);
      expect(seal).not.toBeNull();
      const forged = { ...seal!, signature: "0".repeat(64) };
      writeFileSync(`${file}.seal.json`, `${JSON.stringify(forged)}\n`);
      expect(verifyFile(file, dir)).toEqual({ valid: false, reason: "signature mismatch" });
      rmSync(`${file}.seal.json`);
      expect(verifyFile(file, dir)).toEqual({ valid: false, reason: "no seal file" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails under a different machine key and when the file is gone", () => {
    const dirA = tempDir();
    const dirB = tempDir();
    try {
      const file = join(dirA, "handoff.md");
      writeFileSync(file, "do the thing");
      expect(sealFile(file, dirA)).not.toBeNull();
      expect(verifyFile(file, dirB)).toEqual({ valid: false, reason: "signature mismatch" });
      expect(sealFile(join(dirA, "missing.md"), dirA)).toBeNull();
      expect(verifyFile(join(dirA, "missing.md"), dirA)).toEqual({ valid: false, reason: "file unreadable" });
    } finally {
      rmSync(dirA, { recursive: true, force: true });
      rmSync(dirB, { recursive: true, force: true });
    }
  });
});
