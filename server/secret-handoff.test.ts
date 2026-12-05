import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  cancelHandoff,
  consumeForCall,
  hasPending,
  pasteSecret,
  pendingCount,
  requestHandoff,
  sweepExpired,
} from "./secret-handoff.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-handoff-"));
}

describe("secret handoff", () => {
  it("pastes once, runs the one call with the secret, and then holds nothing retrievable", async () => {
    const dir = tempDir();
    try {
      const id = requestHandoff("one-time API key for the migration call");
      expect(id).not.toBeNull();
      expect(hasPending(id!)).toBe(true);
      expect(pendingCount()).toBe(1);
      expect(pasteSecret(id!, "sk-live-only-once")).toBe(true);
      expect(pasteSecret(id!, "second paste")).toBe(false);
      let seenInsideCall: string | null = null;
      const result = await consumeForCall(id!, async (secret) => {
        seenInsideCall = secret;
        return "called";
      });
      expect(result).toBe("called");
      expect(seenInsideCall).toBe("sk-live-only-once");
      expect(hasPending(id!)).toBe(false);
      expect(pendingCount()).toBe(0);
      await expect(consumeForCall(id!, async () => "again")).rejects.toThrow("Unknown or expired");
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("destroys the secret even when the call throws", async () => {
    const id = requestHandoff("key for a failing call");
    expect(id).not.toBeNull();
    expect(pasteSecret(id!, "do-not-keep-me")).toBe(true);
    await expect(consumeForCall(id!, async () => {
      throw new Error("provider refused");
    })).rejects.toThrow("provider refused");
    expect(pendingCount()).toBe(0);
    expect(hasPending(id!)).toBe(false);
  });

  it("refuses to run a handoff with no pasted secret, and keeps the handoff for a later paste", async () => {
    const id = requestHandoff("nothing pasted yet");
    expect(id).not.toBeNull();
    await expect(consumeForCall(id!, async () => "x")).rejects.toThrow("No secret was pasted");
    expect(pasteSecret(id!, "now pasted")).toBe(true);
    await expect(consumeForCall(id!, async (secret) => secret)).resolves.toBe("now pasted");
    expect(pendingCount()).toBe(0);
  });

  it("expires unclaimed handoffs and drops them on sweep", () => {
    const now = 1_000_000;
    const id = requestHandoff("short-lived", 60_000, now);
    expect(id).not.toBeNull();
    expect(hasPending(id!, now + 59_999)).toBe(true);
    expect(hasPending(id!, now + 60_000)).toBe(false);
    const id2 = requestHandoff("also short-lived", 1_000, now);
    expect(pasteSecret(id2!, "gone soon", now)).toBe(true);
    expect(sweepExpired(now + 60_000)).toBe(1);
    expect(pendingCount(now + 60_000)).toBe(0);
    expect(pasteSecret(id2!, "too late", now + 60_000)).toBe(false);
  });

  it("cancels a handoff and refuses unknown ids", () => {
    const id = requestHandoff("cancel me");
    expect(id).not.toBeNull();
    expect(pasteSecret(id!, "secret")).toBe(true);
    expect(cancelHandoff(id!)).toBe(true);
    expect(cancelHandoff(id!)).toBe(false);
    expect(hasPending(id!)).toBe(false);
    expect(pasteSecret("no-such-id", "x")).toBe(false);
    expect(pendingCount()).toBe(0);
  });

  it("refuses an unusable purpose, ttl, or secret", () => {
    expect(requestHandoff("")).toBeNull();
    expect(requestHandoff("ok", 0)).toBeNull();
    expect(requestHandoff("ok", -5)).toBeNull();
    const id = requestHandoff("too long a secret");
    expect(id).not.toBeNull();
    expect(pasteSecret(id!, "")).toBe(false);
    expect(pasteSecret(id!, "x".repeat(8_193))).toBe(false);
    expect(cancelHandoff(id!)).toBe(true);
  });
});
