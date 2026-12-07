import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { detectTestCommand } from "./test-command.ts";

describe("detectTestCommand", () => {
  it("prefers the project's own npm test", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { test: "vitest run" } }));
    writeFileSync(join(dir, "pytest.ini"), "");
    expect(detectTestCommand(dir)).toBe("npm test");
  });

  it("ignores a package.json without a test script", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { build: "tsc" } }));
    expect(detectTestCommand(dir)).toBeNull();
  });

  it("detects pytest by its files", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    mkdirSync(join(dir, "tests"));
    expect(detectTestCommand(dir)).toBe("pytest");
    const iniDir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(iniDir, "pytest.ini"), "");
    expect(detectTestCommand(iniDir)).toBe("pytest");
    const pyprojectDir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(pyprojectDir, "pyproject.toml"), "[tool.pytest.ini_options]\n");
    expect(detectTestCommand(pyprojectDir)).toBe("pytest");
    const plainDir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(plainDir, "pyproject.toml"), "[project]\nname = \"x\"\n");
    expect(detectTestCommand(plainDir)).toBeNull();
  });

  it("detects go test and cargo test", () => {
    const goDir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(goDir, "go.mod"), "module example.com/x\n");
    expect(detectTestCommand(goDir)).toBe("go test ./...");
    const cargoDir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    writeFileSync(join(cargoDir, "Cargo.toml"), "[package]\nname = \"x\"\n");
    expect(detectTestCommand(cargoDir)).toBe("cargo test");
  });

  it("returns null when no runner is recognised", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-test-command-"));
    expect(detectTestCommand(dir)).toBeNull();
  });
});
