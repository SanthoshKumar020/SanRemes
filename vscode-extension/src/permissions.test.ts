/** Permission modes: the gate, the deny list, and the stored-value fallback. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  isDestructiveShell,
  modeAllowsEdit,
  modeAllowsShell,
  parsePermissionMode,
  permissionModeInfo,
  permissionModeLine,
} from "./permissions";

describe("parsePermissionMode", () => {
  test("unknown, missing and empty values fail closed to ask", () => {
    assert.equal(parsePermissionMode(undefined), "ask");
    assert.equal(parsePermissionMode(""), "ask");
    assert.equal(parsePermissionMode("bypass"), "ask");
    assert.equal(parsePermissionMode("full"), "full");
    assert.equal(parsePermissionMode("always"), "always");
  });
});

describe("mode gating", () => {
  test("ask allows nothing by itself", () => {
    assert.equal(modeAllowsEdit("ask"), false);
    assert.equal(modeAllowsShell("ask"), false);
  });
  test("always allows edits but not shell", () => {
    assert.equal(modeAllowsEdit("always"), true);
    assert.equal(modeAllowsShell("always"), false);
  });
  test("full allows both", () => {
    assert.equal(modeAllowsEdit("full"), true);
    assert.equal(modeAllowsShell("full"), true);
  });
  test("every mode has a label and a description", () => {
    for (const mode of ["ask", "always", "full"] as const) {
      const info = permissionModeInfo(mode);
      assert.ok(info.label.length > 0);
      assert.ok(info.description.length > 0);
    }
  });
  test("the mode line says what will happen", () => {
    assert.match(permissionModeLine("ask"), /approve every edit/);
    assert.match(permissionModeLine("always"), /applied automatically/);
    assert.match(permissionModeLine("full"), /without asking/);
  });
});

describe("isDestructiveShell", () => {
  test("deletes, formats, forced git and database drops still ask", () => {
    assert.equal(isDestructiveShell("rm -rf /"), true);
    assert.equal(isDestructiveShell("rm -rf node_modules"), true);
    assert.equal(isDestructiveShell("rm --recursive build"), true);
    assert.equal(isDestructiveShell("format C:"), true);
    assert.equal(isDestructiveShell("git push --force"), true);
    assert.equal(isDestructiveShell("git reset --hard"), true);
    assert.equal(isDestructiveShell("DROP DATABASE prod"), true);
    assert.equal(isDestructiveShell("shutdown /s"), true);
  });
  test("ordinary commands pass", () => {
    assert.equal(isDestructiveShell("npm test"), false);
    assert.equal(isDestructiveShell("rm file.txt"), false);
    assert.equal(isDestructiveShell("git push"), false);
    assert.equal(isDestructiveShell("mkdir -p src/lib"), false);
    assert.equal(isDestructiveShell("echo hello > out.txt"), false);
  });
});
