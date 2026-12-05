import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import test from "node:test";

import { openInVsCode, resolveVsCode, vscodeStatus } from "./vscode-open.mjs";

const dirStats = { stat: async () => ({ isDirectory: () => true, isFile: () => false }) };

test("openInVsCode opens a folder with code on PATH", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  const seen = [];
  const result = await openInVsCode(join(home, "proj"), {
    launch: async (command, args, options) => { seen.push([command, args, options]); },
    which: async () => "code",
    fsp: { stat: async (target) => { assert.equal(target, join(home, "proj")); return { isDirectory: () => true }; } },
  });
  assert.deepEqual(result, { status: "opened", resolvedFrom: "path", foundAt: "code" });
  assert.deepEqual(seen, [["code", [join(home, "proj")], { shell: false }]]);
});

test("openInVsCode refuses files, missing folders and relative paths", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  let launched = 0;
  const launch = async () => { launched += 1; };
  const fileStats = { stat: async () => ({ isDirectory: () => false }) };
  assert.deepEqual(await openInVsCode(join(home, "notes.txt"), { launch, fsp: fileStats, which: async () => "code" }), { status: "not-folder" });
  assert.deepEqual(await openInVsCode(join(home, "gone"), { launch, fsp: { stat: async () => { throw new Error("ENOENT"); } }, which: async () => "code" }), { status: "missing" });
  assert.deepEqual(await openInVsCode("relative/path", { launch, which: async () => "code" }), { status: "invalid" });
  assert.deepEqual(await openInVsCode("", { launch, which: async () => "code" }), { status: "invalid" });
  assert.equal(launched, 0);
});

test("openInVsCode launches the code.cmd shim through a shell on Windows", async () => {
  const target = win32.join("C:", "Users", "ELCOT", "proj");
  const shim = win32.join("C:", "Program Files", "Microsoft VS Code", "bin", "code.cmd");
  const seen = [];
  const result = await openInVsCode(target, {
    launch: async (command, args, options) => { seen.push([command, args, options]); },
    which: async () => shim,
    fsp: { stat: async () => ({ isDirectory: () => true }) },
    pathApi: win32,
    platform: "win32",
    env: {},
  });
  assert.deepEqual(result, { status: "opened", resolvedFrom: "path", foundAt: shim });
  assert.deepEqual(seen, [[shim, [target], { shell: true }]]);
});

test("openInVsCode falls back to the installed Code.exe when code is not on PATH", async () => {
  const target = win32.join("C:", "Users", "ELCOT", "proj");
  const exe = win32.join("C:", "Program Files", "Microsoft VS Code", "Code.exe");
  const seen = [];
  const result = await openInVsCode(target, {
    launch: async (command, args, options) => { seen.push([command, args, options]); },
    which: async () => null,
    fsp: {
      stat: async (candidate) => {
        if (candidate === target) return { isDirectory: () => true, isFile: () => false };
        if (candidate === exe) return { isDirectory: () => false, isFile: () => true };
        throw new Error("ENOENT");
      },
    },
    pathApi: win32,
    platform: "win32",
    env: { PROGRAMFILES: win32.join("C:", "Program Files") },
  });
  assert.deepEqual(result, { status: "opened", resolvedFrom: "known-location", foundAt: exe });
  assert.deepEqual(seen, [[exe, [target], { shell: false }]]);
});

test("openInVsCode reports not-installed when VS Code is nowhere", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  let launched = 0;
  const result = await openInVsCode(home, {
    launch: async () => { launched += 1; },
    which: async () => null,
    fsp: { stat: async (candidate) => { if (candidate === home) return { isDirectory: () => true, isFile: () => false }; throw new Error("ENOENT"); } },
    platform: "win32",
    env: {},
  });
  assert.deepEqual(result, { status: "not-installed" });
  assert.equal(launched, 0);
});

test("openInVsCode reports launch-failed with the underlying error", async () => {
  const home = await mkdtemp(join(tmpdir(), "sanremes-vscode-"));
  const result = await openInVsCode(home, {
    launch: async () => { throw new Error("spawn code ENOENT"); },
    which: async () => "code",
    fsp: dirStats,
  });
  assert.deepEqual(result, { status: "launch-failed", detail: "spawn code ENOENT" });
});

test("resolveVsCode prefers PATH over the install folders", async () => {
  const resolved = await resolveVsCode({
    which: async () => "/usr/bin/code",
    fsp: { stat: async () => { throw new Error("ENOENT"); } },
  });
  assert.deepEqual(resolved, { command: "/usr/bin/code", shell: false, source: "path", foundAt: "/usr/bin/code" });
});

test("vscodeStatus says how VS Code was found, or that it was not", async () => {
  assert.deepEqual(
    await vscodeStatus({ which: async () => "/usr/bin/code", fsp: dirStats }),
    { found: true, source: "path", path: "/usr/bin/code" },
  );
  assert.deepEqual(
    await vscodeStatus({ which: async () => null, fsp: { stat: async () => { throw new Error("ENOENT"); } }, platform: "win32", env: {} }),
    { found: false, source: null, path: null },
  );
});
