import assert from "node:assert/strict";
import test from "node:test";
import { isSafeRelativePath, parseEditBlocks, parseShellActionData, parseShellBlocks, shellActionData } from "./edits";

test("parseEditBlocks extracts whole-file edits with their paths", () => {
  const reply = [
    "Here is the change:",
    "```edit:src/app.ts",
    "export const x = 1;",
    "```",
    "And another:",
    "```edit:src/lib/util.ts",
    "export {}",
    "```",
  ].join("\n");
  assert.deepEqual(parseEditBlocks(reply), [
    { path: "src/app.ts", content: "export const x = 1;" },
    { path: "src/lib/util.ts", content: "export {}" },
  ]);
});

test("parseEditBlocks ignores unsafe paths and unclosed blocks", () => {
  const reply = ["```edit:../escape.ts", "x", "```", "```edit:src/ok.ts", "y"].join("\n");
  assert.deepEqual(parseEditBlocks(reply), []);
});

test("parseShellBlocks takes shell, bash, sh, zsh and PowerShell blocks", () => {
  const reply = [
    "Run this:",
    "```shell",
    "npm test",
    "```",
    "And this:",
    "```bash",
    "echo bash",
    "```",
    "```sh",
    "echo sh",
    "```",
    "```zsh",
    "echo zsh",
    "```",
    "```powershell",
    "Get-ChildItem",
    "```",
    "```pwsh",
    "Get-Date",
    "```",
    "For example:",
    "```python",
    "print('not a command')",
    "```",
  ].join("\n");
  assert.deepEqual(parseShellBlocks(reply), [
    { command: "npm test", language: "shell" },
    { command: "echo bash", language: "bash" },
    { command: "echo sh", language: "sh" },
    { command: "echo zsh", language: "zsh" },
    { command: "Get-ChildItem", language: "powershell" },
    { command: "Get-Date", language: "pwsh" },
  ]);
});

test("shellActionData round-trips through parseShellActionData", () => {
  const block = { command: "Get-ChildItem", language: "powershell" as const };
  assert.deepEqual(parseShellActionData(shellActionData(block)), block);
  assert.deepEqual(parseShellActionData("npm test"), { command: "npm test", language: "shell" });
  assert.deepEqual(parseShellActionData(JSON.stringify({ command: "x", language: "tcsh" })), { command: "x", language: "shell" });
});

test("isSafeRelativePath rejects escapes, absolute paths and drive letters", () => {
  assert.equal(isSafeRelativePath("src/app.ts"), true);
  assert.equal(isSafeRelativePath("../x.ts"), false);
  assert.equal(isSafeRelativePath("/etc/passwd"), false);
  assert.equal(isSafeRelativePath("C:\\x.ts"), false);
  assert.equal(isSafeRelativePath(""), false);
  assert.equal(isSafeRelativePath("a//b"), false);
});
