import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { defaultManifest } from "./governance/manifest.ts";
import type { ScopeManifest } from "./governance/types.ts";
import { evaluateGate } from "./governance/engine.ts";
import { saveManifest } from "./governance/store.ts";
import { listStanding, recordStanding, setStandingEnforced, standingFor, standingGate, tierForScore } from "./standing.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-standing-"));
}

describe("tierForScore", () => {
  it("climbs from new to earning to trusted, and drops below zero to restricted", () => {
    expect(tierForScore(-1)).toBe("restricted");
    expect(tierForScore(0)).toBe("new");
    expect(tierForScore(2)).toBe("new");
    expect(tierForScore(3)).toBe("earning");
    expect(tierForScore(9)).toBe("earning");
    expect(tierForScore(10)).toBe("trusted");
  });
});

describe("recordStanding", () => {
  it("earns one point per clean run and loses five per denial and two per failure", () => {
    const dir = tempDir();
    try {
      expect(recordStanding("bot-a", "clean", dir)?.score).toBe(1);
      expect(recordStanding("bot-a", "clean", dir)?.cleanRuns).toBe(2);
      expect(recordStanding("bot-a", "denied", dir)?.score).toBe(-3);
      expect(recordStanding("bot-a", "failed", dir)?.score).toBe(-5);
      const found = standingFor("bot-a", dir);
      expect(found?.tier).toBe("restricted");
      expect(found?.record.denied).toBe(1);
      expect(found?.record.failed).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses an unusable bot id and returns null for a bot with no record", () => {
    const dir = tempDir();
    try {
      expect(recordStanding("", "clean", dir)).toBeNull();
      expect(standingFor("nobody", dir)).toBeNull();
      expect(listStanding(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lists bots newest first and keeps enforcement across outcomes", () => {
    const dir = tempDir();
    try {
      recordStanding("bot-a", "clean", dir);
      recordStanding("bot-b", "clean", dir);
      expect(setStandingEnforced("bot-b", true, dir)).toBe(true);
      recordStanding("bot-b", "denied", dir);
      const listed = listStanding(dir);
      expect(listed.map((entry) => entry.record.botId).sort()).toEqual(["bot-a", "bot-b"]);
      expect(listed.find((entry) => entry.record.botId === "bot-b")!.record.enforced).toBe(true);
      expect(setStandingEnforced("", true, dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("standingGate", () => {
  it("has no opinion without a record, with enforcement off, or for a non-allow verdict", () => {
    const dir = tempDir();
    try {
      expect(standingGate("bot-a", "send", "allow", dir)).toBeNull();
      recordStanding("bot-a", "clean", dir);
      expect(standingGate("bot-a", "send", "allow", dir)).toBeNull();
      expect(standingGate("bot-a", "send", "ask", dir)).toBeNull();
      expect(standingGate("bot-a", "send", "deny", dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("asks a new bot about sends and writes but lets it read and search", () => {
    const dir = tempDir();
    try {
      recordStanding("bot-a", "clean", dir);
      expect(setStandingEnforced("bot-a", true, dir)).toBe(true);
      expect(standingGate("bot-a", "send", "allow", dir)?.rule).toBe("standing.new");
      expect(standingGate("bot-a", "file-write", "allow", dir)?.rule).toBe("standing.new");
      expect(standingGate("bot-a", "shell", "allow", dir)?.rule).toBe("standing.new");
      expect(standingGate("bot-a", "read", "allow", dir)).toBeNull();
      expect(standingGate("bot-a", "network", "allow", dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lets an earning bot write files but still asks about sends and shell", () => {
    const dir = tempDir();
    try {
      for (let i = 0; i < 3; i++) recordStanding("bot-a", "clean", dir);
      expect(setStandingEnforced("bot-a", true, dir)).toBe(true);
      expect(standingGate("bot-a", "file-write", "allow", dir)).toBeNull();
      expect(standingGate("bot-a", "send", "allow", dir)?.rule).toBe("standing.earning");
      expect(standingGate("bot-a", "shell", "allow", dir)?.rule).toBe("standing.earning");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lets a trusted bot run unsupervised and asks a restricted bot about everything but reads", () => {
    const dir = tempDir();
    try {
      for (let i = 0; i < 10; i++) recordStanding("bot-trusted", "clean", dir);
      expect(setStandingEnforced("bot-trusted", true, dir)).toBe(true);
      expect(standingGate("bot-trusted", "send", "allow", dir)).toBeNull();
      recordStanding("bot-bad", "denied", dir);
      expect(setStandingEnforced("bot-bad", true, dir)).toBe(true);
      expect(standingGate("bot-bad", "network", "allow", dir)?.rule).toBe("standing.restricted");
      expect(standingGate("bot-bad", "read", "allow", dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("standing in the governance gate", () => {
  it("downgrades an allowed send to ask for a new enforced bot, and leaves reads alone", () => {
    const botId = `bot-standing-${Date.now()}`;
    const manifest: ScopeManifest = { ...defaultManifest(botId), classes: { ...defaultManifest(botId).classes, send: "allow", read: "allow" } };
    expect(saveManifest(manifest)).not.toBeNull();
    recordStanding(botId, "clean");
    expect(setStandingEnforced(botId, true)).toBe(true);
    const send = evaluateGate({ botId, tool: "message_person", manifest });
    expect(send.verdict).toBe("ask");
    expect(send.rule).toBe("standing.new");
    expect(send.reason).toContain("standing is new");
    expect(evaluateGate({ botId, tool: "read_file", manifest }).verdict).toBe("allow");
  });

  it("does not touch a bot with no standing record", () => {
    const botId = `bot-standing-clean-${Date.now()}`;
    const manifest: ScopeManifest = { ...defaultManifest(botId), classes: { ...defaultManifest(botId).classes, send: "allow" } };
    expect(evaluateGate({ botId, tool: "message_person", manifest }).verdict).toBe("allow");
  });
});
