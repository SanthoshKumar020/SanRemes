import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { SecurityScanSource } from "../../shared/security-scan.ts";
import { mcpScanKey, SecurityScanStore, skillScanKey } from "./store.ts";

const source = (overrides: Partial<SecurityScanSource> = {}): SecurityScanSource => ({
  kind: "mcp",
  id: "githab",
  label: "MCP server “githab”",
  scannedAt: "2026-12-05T03:00:00.000Z",
  toolCount: 2,
  findings: [
    { id: "typosquat::", rule: "typosquat", severity: "high", reason: "One edit away from github.", evidence: "githab" },
    { id: "shell-exec:search:", rule: "shell-exec", severity: "medium", reason: "Runs shell commands.", evidence: "search", tool: "search" },
  ],
  worst: "high",
  ...overrides,
});

const tempDir = (): string => mkdtempSync(join(tmpdir(), "security-scan-"));

describe("SecurityScanStore", () => {
  it("reports a source and lists one inbox row per source with findings", () => {
    const dir = tempDir();
    try {
      const store = new SecurityScanStore(dir);
      store.record(source());
      const report = store.report();
      expect(report.sources).toHaveLength(1);
      expect(report.sources[0]?.worst).toBe("high");
      const rows = store.inboxRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.kind).toBe("scan");
      expect(rows[0]?.tab).toBe("info");
      expect(rows[0]?.unread).toBe(true);
      expect(rows[0]?.scan?.findings).toBe(2);
      expect(rows[0]?.scan?.severity).toBe("high");
      expect(rows[0]?.scan?.rule).toBe("typosquat");
      expect(rows[0]?.id).toBe(`scan:${mcpScanKey("githab")}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a dismissed finding stays dismissed across a re-scan, and only new findings surface", () => {
    const dir = tempDir();
    try {
      const store = new SecurityScanStore(dir);
      store.record(source());
      expect(store.dismiss(mcpScanKey("githab"), "typosquat::")).toBe(true);
      expect(store.inboxRows()[0]?.scan?.findings).toBe(1);
      expect(store.inboxRows()[0]?.scan?.rule).toBe("shell-exec");
      store.record(source());
      expect(store.inboxRows()[0]?.scan?.findings).toBe(1);
      const newer = source({ scannedAt: "2026-12-05T04:00:00.000Z", findings: [
        { id: "typosquat::", rule: "typosquat", severity: "high", reason: "One edit away from github.", evidence: "githab" },
        { id: "prompt-injection:search:", rule: "prompt-injection", severity: "critical", reason: "Tells the model what to do.", evidence: "ignore", tool: "search" },
      ] });
      store.record(newer);
      const rows = store.inboxRows();
      expect(rows[0]?.scan?.findings).toBe(1);
      expect(rows[0]?.scan?.severity).toBe("critical");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("dismissing a whole row clears it, and a clean re-scan clears it too", () => {
    const dir = tempDir();
    try {
      const store = new SecurityScanStore(dir);
      store.record(source());
      expect(store.dismiss(mcpScanKey("githab"))).toBe(true);
      expect(store.inboxRows()).toEqual([]);
      expect(store.report().sources[0]?.findings).toEqual([]);
      store.record(source({ findings: [] }));
      expect(store.inboxRows()).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("marks rows read, and a re-scan makes the row unread again", () => {
    const dir = tempDir();
    try {
      const store = new SecurityScanStore(dir);
      const now = Date.now();
      const at = (ms: number): string => new Date(ms).toISOString();
      store.record(source({ scannedAt: at(now - 3_600_000) }));
      expect(store.markRead(mcpScanKey("githab"), now - 1_800_000)).toBe(true);
      expect(store.inboxRows()[0]?.unread).toBe(false);
      store.record(source({ scannedAt: at(now - 600_000) }));
      expect(store.inboxRows()[0]?.unread).toBe(true);
      expect(store.markAllRead()).toBe(1);
      expect(store.inboxRows()[0]?.unread).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prunes sources that no longer exist and persists across restarts", () => {
    const dir = tempDir();
    try {
      const first = new SecurityScanStore(dir);
      first.record(source());
      first.record(source({ kind: "skill", id: "notes", botId: "bot-1", label: "Skill “notes”", scannedAt: "2026-12-05T03:00:00.000Z", findings: [] }));
      first.prune(new Set([mcpScanKey("githab")]));
      expect(first.report().sources).toHaveLength(1);
      const second = new SecurityScanStore(dir);
      expect(second.report().sources).toHaveLength(1);
      expect(second.report().sources[0]?.id).toBe("githab");
      expect(skillScanKey("bot-1", "notes")).toBe("skill:bot-1:notes");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("defaults the scan mode to warn and persists a changed mode across restarts", () => {
    const dir = tempDir();
    try {
      const first = new SecurityScanStore(dir);
      expect(first.scanMode()).toBe("warn");
      expect(first.report().mode).toBe("warn");
      first.setScanMode("block");
      expect(first.scanMode()).toBe("block");
      const second = new SecurityScanStore(dir);
      expect(second.scanMode()).toBe("block");
      expect(second.report().mode).toBe("block");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("round-trips a skill fingerprint with its source", () => {
    const dir = tempDir();
    try {
      const first = new SecurityScanStore(dir);
      first.record(source({ kind: "skill", id: "notes", botId: "bot-1", label: "Skill “notes”", fingerprint: "abc123" }));
      const second = new SecurityScanStore(dir);
      expect(second.report().sources[0]?.fingerprint).toBe("abc123");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("starts fresh on a corrupt file", () => {
    const dir = tempDir();
    try {
      writeFileSync(join(dir, "security-scan.json"), "{not json");
      const store = new SecurityScanStore(dir);
      expect(store.report().sources).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
