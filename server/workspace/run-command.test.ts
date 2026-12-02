import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { runWorkspaceCommand, WORKSPACE_COMMAND_OUTPUT_LIMIT } from "./run-command.ts";

describe("runWorkspaceCommand", () => {
  it("runs a command in the given folder and reports its output", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-run-command-"));
    const result = await runWorkspaceCommand(dir, "echo hello");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("hello\n");
    expect(result.timedOut).toBe(false);
    expect(result.truncated).toBe(false);
  });

  it("reports a failing exit code with its stderr", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-run-command-"));
    const result = await runWorkspaceCommand(dir, "echo oops >&2; exit 3");
    expect(result.exitCode).toBe(3);
    expect(result.stderr).toBe("oops\n");
    expect(result.timedOut).toBe(false);
  });

  it("times out a long command and reports it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-run-command-"));
    const result = await runWorkspaceCommand(dir, "sleep 5", { timeoutMs: 200 });
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBeNull();
  });

  it("caps output at the limit", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-run-command-"));
    const result = await runWorkspaceCommand(dir, "yes | head -c 200000", { outputLimit: 1000 });
    expect(result.stdout).toHaveLength(1000);
    expect(result.truncated).toBe(true);
    expect(WORKSPACE_COMMAND_OUTPUT_LIMIT).toBe(64 * 1024);
  });
});
