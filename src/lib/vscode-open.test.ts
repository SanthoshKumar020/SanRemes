import { describe, expect, it } from "vitest";

import { vscodeOpenError, type VsCodeOpenResult } from "./vscode-open";

const t = (key: string, params?: Record<string, string | number>): string =>
  params?.error ? `${key} (${params.error})` : key;

describe("vscodeOpenError", () => {
  it("says nothing when VS Code opened", () => {
    expect(vscodeOpenError({ status: "opened" }, t)).toBe("");
  });

  it("says VS Code is not installed", () => {
    expect(vscodeOpenError({ status: "not-installed" }, t)).toBe("workspace.vscodeNotInstalled");
  });

  it("shows the underlying launch error", () => {
    expect(vscodeOpenError({ status: "launch-failed", detail: "spawn code ENOENT" }, t)).toBe(
      "workspace.vscodeLaunchFailed (spawn code ENOENT)",
    );
  });

  it("blames the folder, not VS Code, for folder problems", () => {
    for (const status of ["not-folder", "missing", "invalid"] as const) {
      const result: VsCodeOpenResult = { status };
      expect(vscodeOpenError(result, t)).toBe("workspace.vscodeFolderError");
    }
  });
});
