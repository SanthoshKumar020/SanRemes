import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { TERMINAL_IDLE_REAP_MS, TerminalSessionManager } from "./terminal-session.ts";

const waitFor = async (check: () => boolean, timeoutMs = 5000): Promise<boolean> => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return check();
};

describe("TerminalSessionManager", () => {
  it("runs a command and streams its output back", async () => {
    const manager = new TerminalSessionManager();
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const session = manager.start("co", root);
    expect(session.running).toBe(true);
    expect(session.cwd).toBe(root);
    expect(manager.write("co", session.sessionId, "echo hello-terminal\n")).toBe(true);
    const seen = await waitFor(() => {
      const out = manager.read("co", session.sessionId, 0);
      return out !== null && out.chunks.some((chunk) => chunk.text.includes("hello-terminal"));
    });
    expect(seen).toBe(true);
    const out = manager.read("co", session.sessionId, 0)!;
    expect(out.running).toBe(true);
    expect(out.chunks.length).toBeGreaterThan(0);
    expect(out.nextSeq).toBe(out.chunks[out.chunks.length - 1]!.seq + 1);
    expect(manager.stop("co", session.sessionId)).toBe(true);
  });

  it("returns only the chunks after a sequence number", async () => {
    const manager = new TerminalSessionManager();
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const session = manager.start("co", root);
    manager.write("co", session.sessionId, "echo first\n");
    await waitFor(() => {
      const out = manager.read("co", session.sessionId, 0);
      return out !== null && out.chunks.some((chunk) => chunk.text.includes("first"));
    });
    const first = manager.read("co", session.sessionId, 0)!;
    const second = manager.read("co", session.sessionId, first.nextSeq)!;
    expect(second.chunks).toEqual([]);
    manager.write("co", session.sessionId, "echo second\n");
    await waitFor(() => {
      const out = manager.read("co", session.sessionId, first.nextSeq);
      return out !== null && out.chunks.some((chunk) => chunk.text.includes("second"));
    });
    manager.stop("co", session.sessionId);
  });

  it("tracks cd between lines, and ignores a cd into nowhere", async () => {
    const manager = new TerminalSessionManager();
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const sub = join(root, "sub");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(sub);
    const session = manager.start("co", root);
    manager.write("co", session.sessionId, "cd sub\n");
    expect(manager.get("co")?.cwd).toBe(sub);
    manager.write("co", session.sessionId, "cd /definitely/not/here\n");
    expect(manager.get("co")?.cwd).toBe(sub);
    manager.write("co", session.sessionId, "cd ..\n");
    expect(manager.get("co")?.cwd).toBe(root);
    manager.stop("co", session.sessionId);
  });

  it("returns the live session instead of starting a second one", () => {
    const manager = new TerminalSessionManager();
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const first = manager.start("co", root);
    const second = manager.start("co", root);
    expect(second.sessionId).toBe(first.sessionId);
    manager.stop("co", first.sessionId);
  });

  it("reports a stopped session as gone, and refuses its input", async () => {
    const manager = new TerminalSessionManager();
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const session = manager.start("co", root);
    expect(manager.stop("co", session.sessionId)).toBe(true);
    expect(manager.get("co")).toBe(null);
    expect(manager.write("co", session.sessionId, "echo hi\n")).toBe(false);
    expect(manager.read("co", session.sessionId, 0)).not.toBe(null);
    await waitFor(() => manager.read("co", session.sessionId, 0)?.running === false);
    expect(manager.read("co", session.sessionId, 0)?.running).toBe(false);
  });

  it("reaps a session idle past the window", () => {
    let now = 1000;
    const manager = new TerminalSessionManager(() => now);
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const session = manager.start("co", root);
    expect(manager.get("co")).not.toBe(null);
    now += TERMINAL_IDLE_REAP_MS + 1;
    manager.reapIdle();
    expect(manager.get("co")).toBe(null);
    expect(manager.write("co", session.sessionId, "echo hi\n")).toBe(false);
  });

  it("caps output so a runaway command cannot grow memory without bound", async () => {
    const manager = new TerminalSessionManager();
    const root = mkdtempSync(join(tmpdir(), "sanremes-terminal-"));
    const session = manager.start("co", root);
    manager.write("co", session.sessionId, "seq 1 200000\n");
    await waitFor(() => {
      const out = manager.read("co", session.sessionId, 0);
      return out !== null && out.chunks.length > 0 && out.chunks[out.chunks.length - 1]!.seq > 100;
    });
    const out = manager.read("co", session.sessionId, 0)!;
    const total = out.chunks.reduce((sum, chunk) => sum + chunk.text.length, 0);
    expect(total).toBeLessThanOrEqual(256 * 1024);
    manager.stop("co", session.sessionId);
  });
});
