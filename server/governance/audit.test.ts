import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  appendDecision,
  decisionFileFor,
  flushDecisionLog,
  readDecisions,
  recordTurnUsage,
  verifyDecisionLog,
} from "../decision-log.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { defaultManifest } from "./manifest.ts";
import { getManifest, saveManifest } from "./store.ts";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "sanremes-governance-"));
});

afterEach(async () => {
  await removeTempDir(dir);
});

describe("scope store", () => {
  it("returns the default manifest for a bot with nothing stored, and round-trips a saved one", () => {
    expect(getManifest("bot-9", dir).classes.read).toBe("allow");
    const manifest = { ...defaultManifest("bot-9"), classes: { ...defaultManifest("bot-9").classes, shell: "deny" as const } };
    expect(saveManifest(manifest, dir)).not.toBeNull();
    expect(getManifest("bot-9", dir).classes.shell).toBe("deny");
    expect(getManifest("bot-other", dir).classes.shell).toBe("allow");
  });

  it("denies everything when the stored file is corrupt", () => {
    saveManifest(defaultManifest("bot-9"), dir);
    writeFileSync(join(dir, "governance", "scopes.json"), "{not json");
    expect(getManifest("bot-9", dir).classes.read).toBe("deny");
  });
});

describe("decision-log hash chain", () => {
  it("verifies a clean log and records per-turn attribution", async () => {
    appendDecision(dir, { threadId: "t1", botId: "b1", tool: "Bash", decision: "auto-approved", source: "full-access" });
    appendDecision(dir, { threadId: "t1", botId: "b1", tool: "Bash", decision: "card-shown", source: "governance-ask" });
    recordTurnUsage(dir, {
      threadId: "t1", botId: "b1", botName: "Scout", intent: "summarise the inbox",
      model: "model-x", provider: "test-driver", promptTokens: 120, completionTokens: 45,
    });
    await flushDecisionLog(dir);
    const rows = readDecisions(dir, 10);
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => typeof row.hash === "string" && typeof row.prevHash === "string")).toBe(true);
    expect(rows[0]?.prevHash).toBe("0".repeat(64));
    expect(rows[1]?.prevHash).toBe(rows[0]?.hash);
    const usage = rows[2]!;
    expect(usage.decision).toBe("turn-usage");
    expect(usage.intent).toBe("summarise the inbox");
    expect(usage.model).toBe("model-x");
    expect(usage.provider).toBe("test-driver");
    expect(usage.promptTokens).toBe(120);
    expect(usage.completionTokens).toBe(45);
    expect(verifyDecisionLog(dir)).toEqual({ verified: true, entriesChecked: 3, firstBadIndex: null });
  });

  it("detects a tampered row", async () => {
    appendDecision(dir, { threadId: "t1", botId: "b1", tool: "Bash", decision: "auto-approved", source: "full-access" });
    appendDecision(dir, { threadId: "t1", botId: "b1", tool: "Bash", decision: "card-shown", source: "governance-ask" });
    await flushDecisionLog(dir);
    expect(verifyDecisionLog(dir).verified).toBe(true);
    const files = readdirSync(join(dir, "decisions"));
    const path = join(dir, "decisions", files[0]!);
    const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
    const tampered = { ...JSON.parse(lines[1]!), decision: "auto-approved" };
    lines[1] = JSON.stringify(tampered);
    writeFileSync(path, lines.join("\n") + "\n");
    expect(verifyDecisionLog(dir)).toEqual({ verified: false, entriesChecked: 2, firstBadIndex: 1 });
  });

  it("skips rows written before hash chaining", async () => {
    const file = decisionFileFor(dir, new Date());
    mkdirSync(join(dir, "decisions"), { recursive: true });
    writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), threadId: "t0", decision: "auto-approved", source: "full-access" }) + "\n");
    appendDecision(dir, { threadId: "t1", botId: "b1", decision: "card-shown", source: "governance-ask" });
    await flushDecisionLog(dir);
    expect(verifyDecisionLog(dir)).toEqual({ verified: true, entriesChecked: 1, firstBadIndex: null });
  });
});
