import assert from "node:assert/strict";
import test from "node:test";
import { isSafeRelativePath, parseEditBlocks, parseShellBlocks } from "./edits";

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

test("parseShellBlocks takes shell blocks only, not bash examples", () => {
  const reply = [
    "Run this:",
    "```shell",
    "npm test",
    "```",
    "For example:",
    "```bash",
    "echo hello",
    "```",
  ].join("\n");
  assert.deepEqual(parseShellBlocks(reply), [{ command: "npm test" }]);
});

test("isSafeRelativePath rejects escapes, absolute paths and drive letters", () => {
  assert.equal(isSafeRelativePath("src/app.ts"), true);
  assert.equal(isSafeRelativePath("../x.ts"), false);
  assert.equal(isSafeRelativePath("/etc/passwd"), false);
  assert.equal(isSafeRelativePath("C:\\x.ts"), false);
  assert.equal(isSafeRelativePath(""), false);
  assert.equal(isSafeRelativePath("a//b"), false);
});
