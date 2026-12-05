// One persistent shell per company workspace: the person types, the shell
// answers, and `cd` sticks between lines — unlike the one-shot runs, which
// start a fresh shell every time. One session per company; a session that
// nobody has touched for ten minutes is reaped. Output is a capped ring, so
// a runaway command cannot grow memory without bound.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

import type { WorkspaceTerminalChunk, WorkspaceTerminalOutput } from "../../shared/workspace.ts";

export const TERMINAL_IDLE_REAP_MS = 10 * 60_000;
export const TERMINAL_MAX_OUTPUT_CHARS = 256 * 1024;

export interface TerminalSession {
  sessionId: string;
  companyId: string;
  cwd: string;
  running: boolean;
  exitCode: number | null;
  startedAt: number;
}

interface LiveSession extends TerminalSession {
  child: ChildProcessWithoutNullStreams;
  chunks: WorkspaceTerminalChunk[];
  chars: number;
  nextSeq: number;
  lastActiveAt: number;
  prevCwd: string | null;
}

const CD_LINE = /^\s*cd(?:\s+(.+?))?\s*$/;

function stripQuotes(text: string): string {
  const trimmed = text.trim();
  if ((trimmed.startsWith("\"") && trimmed.endsWith("\"")) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** The folder a `cd` line moves to, or null when the line is not a plain cd. */
function cdTarget(line: string, cwd: string, prevCwd: string | null): string | null {
  const m = CD_LINE.exec(line);
  if (!m) return null;
  const arg = m[1] === undefined ? "" : stripQuotes(m[1]);
  if (arg === "-") return prevCwd;
  if (arg === "" || arg === "~") return homedir();
  return resolve(cwd, arg);
}

export class TerminalSessionManager {
  private sessions = new Map<string, LiveSession>();
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** The live session for a company, if it is still running. */
  get(companyId: string): TerminalSession | null {
    const session = this.sessions.get(companyId);
    if (!session || !session.running) return null;
    return { sessionId: session.sessionId, companyId, cwd: session.cwd, running: true, exitCode: null, startedAt: session.startedAt };
  }

  /** Start a session, or return the live one when the company already has it. */
  start(companyId: string, cwd: string): TerminalSession {
    this.reapIdle();
    const live = this.sessions.get(companyId);
    if (live && live.running) return this.snapshot(live);
    const shell = process.platform === "win32" ? "cmd.exe" : "/bin/sh";
    const child = spawn(shell, [], { cwd, windowsHide: true });
    const session: LiveSession = {
      sessionId: randomUUID(),
      companyId,
      cwd,
      running: true,
      exitCode: null,
      startedAt: this.now(),
      child,
      chunks: [],
      chars: 0,
      nextSeq: 0,
      lastActiveAt: this.now(),
      prevCwd: null,
    };
    const push = (text: string, stream: "stdout" | "stderr") => {
      if (!text) return;
      session.chunks.push({ seq: session.nextSeq++, text, stream });
      session.chars += text.length;
      while (session.chars > TERMINAL_MAX_OUTPUT_CHARS && session.chunks.length > 0) {
        session.chars -= session.chunks.shift()!.text.length;
      }
      session.lastActiveAt = this.now();
    };
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (text: string) => push(text, "stdout"));
    child.stderr.on("data", (text: string) => push(text, "stderr"));
    child.on("error", (error) => {
      push(`Could not start the terminal: ${error.message}\n`, "stderr");
      session.running = false;
      session.exitCode = 1;
    });
    child.on("close", (code) => {
      session.running = false;
      session.exitCode = typeof code === "number" ? code : 1;
    });
    this.sessions.set(companyId, session);
    return this.snapshot(session);
  }

  /** Write text to the session's stdin. Returns false when there is no live session. */
  write(companyId: string, sessionId: string, text: string): boolean {
    const session = this.sessions.get(companyId);
    if (!session || session.sessionId !== sessionId || !session.running) return false;
    for (const line of text.split("\n")) {
      const target = cdTarget(line, session.cwd, session.prevCwd);
      if (target === null) continue;
      try {
        if (existsSync(target) && statSync(target).isDirectory()) {
          session.prevCwd = session.cwd;
          session.cwd = target;
        }
      } catch {
        // A cd into nowhere leaves the tracked folder as it was; the shell
        // itself prints its own error.
      }
    }
    session.lastActiveAt = this.now();
    try {
      session.child.stdin.write(text);
      return true;
    } catch {
      return false;
    }
  }

  /** Output since a sequence number, plus whether the shell is still alive. */
  read(companyId: string, sessionId: string, afterSeq: number): WorkspaceTerminalOutput | null {
    const session = this.sessions.get(companyId);
    if (!session || session.sessionId !== sessionId) return null;
    session.lastActiveAt = this.now();
    return {
      sessionId: session.sessionId,
      running: session.running,
      cwd: session.cwd,
      exitCode: session.exitCode,
      chunks: session.chunks.filter((chunk) => chunk.seq >= afterSeq),
      nextSeq: session.nextSeq,
    };
  }

  /** Kill the session. Returns false when there was no live session. */
  stop(companyId: string, sessionId: string): boolean {
    const session = this.sessions.get(companyId);
    if (!session || session.sessionId !== sessionId || !session.running) return false;
    session.child.kill("SIGKILL");
    session.running = false;
    session.exitCode = null;
    return true;
  }

  /** Kill sessions idle longer than the reap window. */
  reapIdle(): void {
    const now = this.now();
    for (const [companyId, session] of this.sessions) {
      if (session.running && now - session.lastActiveAt > TERMINAL_IDLE_REAP_MS) {
        session.child.kill("SIGKILL");
        session.running = false;
        session.exitCode = null;
      }
      if (!session.running) this.sessions.delete(companyId);
    }
  }

  private snapshot(session: LiveSession): TerminalSession {
    return {
      sessionId: session.sessionId,
      companyId: session.companyId,
      cwd: session.cwd,
      running: session.running,
      exitCode: session.exitCode,
      startedAt: session.startedAt,
    };
  }
}
