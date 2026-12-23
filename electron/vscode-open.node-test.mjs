import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { openInCursor, openInVsCode } from "./vscode-open.mjs";

test("openInVsCode opens a folder with code", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  const seen = [];
  const result = await openInVsCode(join(home, "proj"), {
    launch: async (command, args) => { seen.push([command, args]); },
    fsp: { stat: async (target) => { assert.equal(target, join(home, "proj")); return { isDirectory: () => true }; } },
  });
  assert.equal(result, "opened");
  assert.deepEqual(seen, [["code", [join(home, "proj")]]]);
});

test("openInVsCode refuses files, missing folders and relative paths", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  let launched = 0;
  const launch = async () => { launched += 1; };
  const fileStats = { stat: async () => ({ isDirectory: () => false }) };
  assert.equal(await openInVsCode(join(home, "notes.txt"), { launch, fsp: fileStats }), "not-folder");
  assert.equal(await openInVsCode(join(home, "gone"), { launch, fsp: { stat: async () => { throw new Error("ENOENT"); } } }), "missing");
  assert.equal(await openInVsCode("relative/path", { launch }), "invalid");
  assert.equal(await openInVsCode("", { launch }), "invalid");
  assert.equal(launched, 0);
});

test("openInVsCode reports failed when code is missing", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  const result = await openInVsCode(home, {
    launch: async () => { throw new Error("spawn code ENOENT"); },
    fsp: { stat: async () => ({ isDirectory: () => true }) },
  });
  assert.equal(result, "failed");
});

test("openInCursor opens a folder with cursor and refuses non-folders", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-cursor-"));
  const seen = [];
  const result = await openInCursor(join(home, "proj"), {
    launch: async (command, args) => { seen.push([command, args]); },
    fsp: { stat: async () => ({ isDirectory: () => true }) },
  });
  assert.equal(result, "opened");
  assert.deepEqual(seen, [["cursor", [join(home, "proj")]]]);
  assert.equal(await openInCursor("relative/path", { launch: async () => {} }), "invalid");
});
