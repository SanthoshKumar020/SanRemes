import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  isPathInside,
  ownTopicFolder,
  parseTopicAccessMode,
  resolveTopicFolder,
  topicAccessAllows,
  topicAccessPrompt,
  topicAccessScopeFor,
  type TopicAccessScope,
} from "./topic-access.ts";

const dataDir = mkdtempSync(join(tmpdir(), "topic-access-data-"));
const folder = mkdtempSync(join(tmpdir(), "topic-access-project-"));
const botId = "bot-1";
const threadId = "thread-1";

function restrictedScope(): TopicAccessScope {
  return topicAccessScopeFor({ accessMode: "restricted", cwd: folder }, { cwd: null }, botId, threadId, dataDir);
}

describe("parseTopicAccessMode", () => {
  it("accepts restricted and full, nothing else", () => {
    expect(parseTopicAccessMode("restricted")).toBe("restricted");
    expect(parseTopicAccessMode("full")).toBe("full");
    expect(parseTopicAccessMode("ask")).toBeNull();
    expect(parseTopicAccessMode(undefined)).toBeNull();
  });
});

describe("resolveTopicFolder", () => {
  it("prefers the thread's own folder, then the bot's, then its own folder", () => {
    expect(resolveTopicFolder({ cwd: folder }, { cwd: "/elsewhere" }, botId, threadId, dataDir)).toBe(folder);
    expect(resolveTopicFolder({ cwd: null }, { cwd: "/elsewhere" }, botId, threadId, dataDir)).toBe(ownTopicFolder(botId, threadId, dataDir));
    expect(resolveTopicFolder({}, { cwd: "/elsewhere" }, botId, threadId, dataDir)).toBe("/elsewhere");
    expect(resolveTopicFolder({}, {}, botId, threadId, dataDir)).toBe(ownTopicFolder(botId, threadId, dataDir));
  });
});

describe("isPathInside", () => {
  it("accepts the folder, its children, and relative paths inside; refuses escapes", () => {
    expect(isPathInside(folder, folder)).toBe(true);
    expect(isPathInside(folder, join(folder, "sub", "notes.txt"))).toBe(true);
    expect(isPathInside(folder, "notes.txt")).toBe(true);
    expect(isPathInside(folder, join(folder, "..", "other"))).toBe(false);
    expect(isPathInside(folder, "/etc/passwd")).toBe(false);
    expect(isPathInside(folder, "../outside.txt")).toBe(false);
  });
});

describe("topicAccessAllows", () => {
  it("has no opinion without a scope or in Full mode", () => {
    expect(topicAccessAllows(undefined, "write_file", { path: "/etc/passwd" })).toBeNull();
    expect(topicAccessAllows({ ...restrictedScope(), mode: "full" }, "write_file", { path: "/etc/passwd" })).toBeNull();
  });

  it("confines file writes and deletes to the folder", () => {
    const scope = restrictedScope();
    expect(topicAccessAllows(scope, "write_file", { path: join(folder, "out.md") })).toBeNull();
    expect(topicAccessAllows(scope, "write_file", { path: "out.md" })).toBeNull();
    expect(topicAccessAllows(scope, "write_file", { path: "/etc/passwd" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "write_file", { path: "../escape.md" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "delete_file", { path: "/etc/passwd" })?.allowed).toBe(false);
  });

  it("confines reads outside the folder to the skills library and the bot's workspace", () => {
    const scope = restrictedScope();
    expect(topicAccessAllows(scope, "read_file", { path: join(folder, "notes.txt") })).toBeNull();
    expect(topicAccessAllows(scope, "read_file", { path: "/etc/passwd" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "read_file", { path: join(scope.readOutside[0]!, "skill", "SKILL.md") })).toBeNull();
    expect(topicAccessAllows(scope, "read_file", { path: join(scope.readOutside[1]!, "SOUL.md") })).toBeNull();
    expect(topicAccessAllows(scope, "attach_file", { path: "/etc/passwd" })?.allowed).toBe(false);
  });

  it("confines local shell commands to absolute paths inside the folder", () => {
    const scope = restrictedScope();
    expect(topicAccessAllows(scope, "exec", { command: "cat notes.txt" })).toBeNull();
    expect(topicAccessAllows(scope, "exec", { command: `cat ${join(folder, "notes.txt")}` })).toBeNull();
    expect(topicAccessAllows(scope, "exec", { command: "cat /etc/passwd" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "exec", { command: "curl https://example.com" })).toBeNull();
  });

  it("refuses remote shells and shared-computer writes, allows its reads", () => {
    const scope = restrictedScope();
    expect(topicAccessAllows(scope, "vm_exec", { command: "ls" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "run_command", { command: "ls" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "computer_call", { tool_name: "screenshot" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "shared_computer", { action: "write_file", path: "x.txt" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "shared_computer", { action: "run_command", command: "ls" })?.allowed).toBe(false);
    expect(topicAccessAllows(scope, "shared_computer", { action: "read_file", path: "x.txt" })).toBeNull();
    expect(topicAccessAllows(scope, "shared_computer", { action: "list_files" })).toBeNull();
  });

  it("leaves pathless tools and the sandboxed Python runner alone", () => {
    const scope = restrictedScope();
    expect(topicAccessAllows(scope, "list_threads", {})).toBeNull();
    expect(topicAccessAllows(scope, "run_python", { code: "print(1)" })).toBeNull();
    expect(topicAccessAllows(scope, "web_search", { query: "x" })).toBeNull();
  });
});

describe("topicAccessPrompt", () => {
  it("says nothing in Full mode and names the folder in Restricted", () => {
    expect(topicAccessPrompt({ ...restrictedScope(), mode: "full" })).toBe("");
    const text = topicAccessPrompt(restrictedScope());
    expect(text).toContain("Restricted");
    expect(text).toContain(folder);
  });
});
