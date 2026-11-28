import assert from "node:assert/strict";
import test from "node:test";
import {
  DIRECT_SYSTEM_PROMPT,
  MAX_DIRECT_CHARS,
  composeDirectMessages,
  composeMessage,
  formatContextBlock,
  parseMentions,
  resolveMentions,
  sliceLines,
} from "./context";

test("parseMentions finds paths, line ranges and single lines", () => {
  assert.deepEqual(parseMentions("look at @src/app.ts and @src/lib.ts:12-20 please"), [
    { path: "src/app.ts" },
    { path: "src/lib.ts", startLine: 12, endLine: 20 },
  ]);
  assert.deepEqual(parseMentions("@README.md:5"), [{ path: "README.md", startLine: 5, endLine: 5 }]);
});

test("parseMentions ignores email addresses and bare @", () => {
  assert.deepEqual(parseMentions("mail me at santo062902@gmail.com"), []);
  assert.deepEqual(parseMentions("hello @ there"), []);
  assert.deepEqual(parseMentions("see https://example.com/@user"), []);
});

test("sliceLines returns the requested range, 1-based", () => {
  const content = ["one", "two", "three", "four"].join("\n");
  assert.equal(sliceLines(content, 2, 3), "two\nthree");
  assert.equal(sliceLines(content, 4), "four");
  assert.equal(sliceLines(content), content);
});

test("formatContextBlock lists the open file, selection, mentions and problems", () => {
  const block = formatContextBlock({
    openFile: "src/app.ts",
    selection: { file: "src/app.ts", startLine: 3, endLine: 4, text: "const x = 1;" },
    mentions: [{ path: "src/lib.ts", resolvedPath: "src/lib.ts", content: "export {}" }],
    diagnostics: [{ file: "src/app.ts", line: 3, column: 7, severity: "error", message: "x is unused" }],
  });
  assert.match(block, /Open file: src\/app\.ts/);
  assert.match(block, /Selection \(src\/app\.ts:3-4\):/);
  assert.match(block, /File src\/lib\.ts:/);
  assert.match(block, /src\/app\.ts:3:7 error: x is unused/);
});

test("composeMessage adds the plan instruction and the format note only when asked", () => {
  const plain = composeMessage("hi", {});
  assert.equal(plain.message, "hi");
  assert.equal(plain.contextAttached, false);
  const planned = composeMessage("add a test", {}, { planMode: true, includeFormatNote: true });
  assert.match(planned.message, /Plan only/);
  assert.match(planned.message, /marked edit: followed by/);
  const withContext = composeMessage("fix it", { openFile: "src/app.ts" });
  assert.equal(withContext.contextAttached, true);
  assert.match(withContext.message, /Open file: src\/app\.ts/);
});

test("composeDirectMessages leads with the system prompt and keeps history in order", () => {
  const messages = composeDirectMessages(
    "fix it",
    { openFile: "src/app.ts" },
    [
      { role: "user", content: "hello" },
      { role: "assistant", content: "hi there" },
    ],
    {},
  );
  assert.deepEqual(messages[0], { role: "system", content: DIRECT_SYSTEM_PROMPT });
  assert.deepEqual(messages[1], { role: "user", content: "hello" });
  assert.deepEqual(messages[2], { role: "assistant", content: "hi there" });
  assert.equal(messages[3].role, "user");
  assert.match(messages[3].content, /fix it/);
  assert.match(messages[3].content, /Open file: src\/app\.ts/);
});

test("composeDirectMessages drops the oldest history first over the cap", () => {
  const big = "x".repeat(9000);
  const history = Array.from({ length: 10 }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", content: big }));
  const messages = composeDirectMessages("hi", {}, history, {});
  const total = messages.reduce((sum, entry) => sum + entry.content.length, 0);
  assert.ok(total <= MAX_DIRECT_CHARS, `total ${total} exceeds the cap`);
  assert.equal(messages.at(-1)?.role, "user");
  assert.match(messages.at(-1)?.content ?? "", /hi/);
});

test("resolveMentions reads files, slices ranges and reports the missing", () => {
  const files = new Map([
    ["/ws/src/app.ts", "line1\nline2\nline3"],
    ["/ws/src/big.ts", "x".repeat(5000)],
  ]);
  const readFile = (absolute: string): string | null => files.get(absolute) ?? null;
  const { resolved, missing, truncated } = resolveMentions(
    [{ path: "src/app.ts", startLine: 2, endLine: 3 }, { path: "src/nope.ts" }, { path: "src/big.ts" }],
    ["/ws"],
    readFile,
  );
  assert.deepEqual(resolved, [
    { path: "src/app.ts", startLine: 2, endLine: 3, resolvedPath: "src/app.ts", content: "line2\nline3" },
    { path: "src/big.ts", resolvedPath: "src/big.ts", content: "x".repeat(4000) },
  ]);
  assert.deepEqual(missing, ["src/nope.ts"]);
  assert.deepEqual(truncated, ["src/big.ts"]);
});
