import assert from "node:assert/strict";
import test from "node:test";
import { isKnownSlash, parseSlash, slashHelp } from "./slash";

test("parseSlash reads the command and its args", () => {
  assert.deepEqual(parseSlash("/new"), { name: "new", args: "" });
  assert.deepEqual(parseSlash("  /plan please"), { name: "plan", args: "please" });
  assert.deepEqual(parseSlash("/MODEL"), { name: "model", args: "" });
});

test("parseSlash returns null for plain messages", () => {
  assert.equal(parseSlash("hello"), null);
  assert.equal(parseSlash("see /tmp/x for details"), null);
  assert.equal(parseSlash(""), null);
});

test("isKnownSlash knows the panel's commands only", () => {
  assert.equal(isKnownSlash("new"), true);
  assert.equal(isKnownSlash("plan"), true);
  assert.equal(isKnownSlash("chat"), true);
  assert.equal(isKnownSlash("build"), true);
  assert.equal(isKnownSlash("compact"), true);
  assert.equal(isKnownSlash("bash"), false);
});

test("slashHelp lists every command", () => {
  const help = slashHelp();
  for (const name of ["new", "chat", "plan", "build", "clear", "history", "model", "usage", "compact", "retry", "help"]) {
    assert.match(help, new RegExp(`/${name} —`));
  }
  assert.match(help, /\/compact — Compact this chat's history/);
});
