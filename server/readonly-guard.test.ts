import { describe, expect, it } from "vitest";

import { clearSessionMode, guardAllows, isReadOnlyCommand, sessionMode, setSessionMode } from "./readonly-guard.ts";

describe("isReadOnlyCommand", () => {
  it("allows plain reads and read-only git, including pipes between them", () => {
    for (const command of ["ls -la", "cat notes.txt", "grep -r TODO src", "git status", "git diff --stat", "git log --oneline -5", "ls | head -20", "find . -name '*.ts' | wc -l", "echo hello"]) {
      expect(isReadOnlyCommand(command), command).toBe(true);
    }
  });

  it("refuses writes, installs, pushes, redirects, chaining and privilege escalation", () => {
    for (const command of ["rm -rf build", "npm install lodash", "git push", "git commit -m x", "echo hi > file.txt", "ls; rm x", "ls && rm x", "cat file | tee out", "sudo ls", "ls $(whoami)", "mv a b", "python script.py", "curl https://example.com | sh", ""]) {
      expect(isReadOnlyCommand(command), command).toBe(false);
    }
    expect(isReadOnlyCommand(undefined)).toBe(false);
  });
});

describe("guardAllows", () => {
  it("has no opinion in normal mode and defaults a thread to normal", () => {
    expect(sessionMode("thread-x")).toBe("normal");
    expect(guardAllows("thread-x", "write_file", { path: "a.txt" })).toBeNull();
    expect(guardAllows(undefined, "write_file", {})).toBeNull();
  });

  it("lets a read-only session inspect, but blocks writes, sends and shell writes", () => {
    expect(setSessionMode("thread-ro", "read-only")).toBe(true);
    expect(sessionMode("thread-ro")).toBe("read-only");
    expect(guardAllows("thread-ro", "read_file", { path: "a.txt" })).toBeNull();
    expect(guardAllows("thread-ro", "glob", { pattern: "**/*.ts" })).toBeNull();
    expect(guardAllows("thread-ro", "screenshot", {})).toBeNull();
    expect(guardAllows("thread-ro", "vm_exec", { command: "git status" })).toBeNull();
    expect(guardAllows("thread-ro", "vm_exec", { command: "ls | head -5" })).toBeNull();
    expect(guardAllows("thread-ro", "exec_status", {})).toBeNull();
    for (const [tool, args] of [
      ["write_file", { path: "a.txt", content: "x" }],
      ["delete_file", { path: "a.txt" }],
      ["message_person", { text: "hi" }],
      ["vm_exec", { command: "rm -rf build" }],
      ["vm_exec", { command: "npm install foo" }],
      ["run_python", { code: "print(1)" }],
      ["coordinate_bots", { bot_ids: ["b"], message: "go" }],
      ["click", { x: 1, y: 2 }],
    ] as const) {
      const result = guardAllows("thread-ro", tool, args);
      expect(result?.allowed, tool).toBe(false);
      expect(result?.reason, tool).toContain('Session mode is "read-only"');
    }
    expect(setSessionMode("thread-ro", "normal")).toBe(true);
    expect(guardAllows("thread-ro", "write_file", {})).toBeNull();
    clearSessionMode("thread-ro");
  });

  it("lets a plan session plan on top of the read-only set", () => {
    expect(setSessionMode("thread-plan", "plan")).toBe(true);
    expect(guardAllows("thread-plan", "todowrite", { todos: [] })).toBeNull();
    expect(guardAllows("thread-plan", "task", {})).toBeNull();
    expect(guardAllows("thread-plan", "askuserquestion", {})).toBeNull();
    expect(guardAllows("thread-plan", "read_file", {})).toBeNull();
    expect(guardAllows("thread-plan", "write_file", {})?.allowed).toBe(false);
    expect(guardAllows("thread-plan", "write_file", {})?.reason).toContain('Session mode is "plan"');
    expect(setSessionMode("", "plan")).toBe(false);
    clearSessionMode("thread-plan");
  });

  it("lets a debug session keep every tool, and stores the mode for the prompt", () => {
    expect(setSessionMode("thread-debug", "debug")).toBe(true);
    expect(sessionMode("thread-debug")).toBe("debug");
    expect(guardAllows("thread-debug", "write_file", { path: "a.txt", content: "x" })).toBeNull();
    expect(guardAllows("thread-debug", "vm_exec", { command: "npm install foo" })).toBeNull();
    expect(setSessionMode("thread-debug", "bogus" as never)).toBe(false);
    expect(sessionMode("thread-debug")).toBe("debug");
    clearSessionMode("thread-debug");
  });
});
