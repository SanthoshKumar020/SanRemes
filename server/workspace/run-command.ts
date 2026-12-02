// One command run inside a workspace root: through the host shell, bounded
// by a timeout and an output cap, and never outside the root. The caller
// resolves the cwd first; this only runs what it is given.
import { execFile } from "node:child_process";

import type { WorkspaceCommandResult } from "../../shared/workspace.ts";

export const WORKSPACE_COMMAND_TIMEOUT_MS = 30_000;
export const WORKSPACE_TEST_TIMEOUT_MS = 120_000;
export const WORKSPACE_COMMAND_OUTPUT_LIMIT = 64 * 1024;

export interface RunWorkspaceCommandOptions {
  timeoutMs?: number;
  outputLimit?: number;
}

function cap(text: string, limit: number): { text: string; truncated: boolean } {
  return text.length > limit ? { text: text.slice(0, limit), truncated: true } : { text, truncated: false };
}

export function runWorkspaceCommand(cwd: string, command: string, opts: RunWorkspaceCommandOptions = {}): Promise<WorkspaceCommandResult> {
  const timeoutMs = opts.timeoutMs ?? WORKSPACE_COMMAND_TIMEOUT_MS;
  const limit = opts.outputLimit ?? WORKSPACE_COMMAND_OUTPUT_LIMIT;
  const started = Date.now();
  const shell = process.platform === "win32" ? "cmd.exe" : "/bin/sh";
  const args = process.platform === "win32" ? ["/c", command] : ["-c", command];
  return new Promise((resolve) => {
    let timedOut = false;
    const child = execFile(shell, args, { cwd, maxBuffer: 1024 * 1024, encoding: "utf8" }, (error, stdout, stderr) => {
      clearTimeout(timer);
      const out = cap(stdout, limit);
      const err = cap(stderr, limit);
      const exitCode = typeof error?.code === "number" ? error.code : error ? 1 : 0;
      resolve({
        command,
        exitCode: timedOut ? null : exitCode,
        stdout: out.text,
        stderr: err.text,
        timedOut,
        truncated: out.truncated || err.truncated,
        durationMs: Date.now() - started,
      });
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    timer.unref?.();
  });
}
