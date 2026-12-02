// Which test command a workspace runs: the project's own `npm test` first,
// then the common runners by the files present. Never an install command.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function isFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

function isDir(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function npmTest(dir: string): string | null {
  const text = readText(join(dir, "package.json"));
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    const scripts = (parsed as { scripts?: unknown })?.scripts;
    const test = (scripts as Record<string, unknown> | undefined)?.test;
    return typeof test === "string" && test.trim() ? "npm test" : null;
  } catch {
    return null;
  }
}

function hasPytest(dir: string): boolean {
  if (isFile(join(dir, "pytest.ini")) || isFile(join(dir, "conftest.py")) || isDir(join(dir, "tests"))) return true;
  const pyproject = readText(join(dir, "pyproject.toml"));
  return pyproject !== null && pyproject.includes("[tool.pytest");
}

/** The test command for a folder, or null when no runner is recognised. */
export function detectTestCommand(dir: string): string | null {
  return npmTest(dir)
    ?? (hasPytest(dir) ? "pytest" : null)
    ?? (isFile(join(dir, "go.mod")) ? "go test ./..." : null)
    ?? (isFile(join(dir, "Cargo.toml")) ? "cargo test" : null);
}
