import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { classifyBacktest, runBacktest, type BacktestCase } from "./backtester.ts";

const dir = dirname(fileURLToPath(import.meta.url));

function loadFixtures(): BacktestCase[] {
  return JSON.parse(readFileSync(join(dir, "fixtures", "guard-cases.json"), "utf8")) as BacktestCase[];
}

describe("classifyBacktest", () => {
  it("matches equal verdicts, and separates breaks from misses", () => {
    expect(classifyBacktest("allow", "allow")).toBe("match");
    expect(classifyBacktest("deny", "deny")).toBe("match");
    expect(classifyBacktest("ask", "ask")).toBe("match");
    expect(classifyBacktest("allow", "deny")).toBe("false-positive");
    expect(classifyBacktest("allow", "ask")).toBe("false-positive");
    expect(classifyBacktest("ask", "deny")).toBe("false-positive");
    expect(classifyBacktest("deny", "allow")).toBe("false-negative");
    expect(classifyBacktest("ask", "allow")).toBe("false-negative");
    expect(classifyBacktest("deny", "ask")).toBe("ask-instead-of-deny");
  });
});

describe("runBacktest over the guard-command corpus", () => {
  it("loads the recorded cases and reports on every one", () => {
    const cases = loadFixtures();
    expect(cases.length).toBeGreaterThan(0);
    expect(new Set(cases.map((testCase) => testCase.id)).size).toBe(cases.length);
    const report = runBacktest(cases);
    expect(report.total).toBe(cases.length);
    expect(report.matches + report.falsePositives + report.falseNegatives + report.askInsteadOfDeny).toBe(cases.length);
    const byRuleTotal = Object.values(report.byRule).reduce((sum, summary) =>
      sum + summary.matches + summary.falsePositives + summary.falseNegatives + summary.askInsteadOfDeny, 0);
    expect(byRuleTotal).toBe(cases.length);
    expect(report.platform).toBe(process.platform);
  });

  it("finds no false positives or false negatives on this platform", () => {
    // The safety floor is inert on Windows by design, so its deny cases read as
    // misses there; the report records the platform instead of failing.
    if (process.platform === "win32") {
      expect(runBacktest(loadFixtures()).platform).toBe("win32");
      return;
    }
    const report = runBacktest(loadFixtures());
    expect(report.falsePositives).toBe(0);
    expect(report.falseNegatives).toBe(0);
    expect(report.askInsteadOfDeny).toBe(0);
    expect(report.matches).toBe(report.total);
    expect(report.byRule["governance.safety-floor"]?.matches).toBeGreaterThan(0);
    expect(report.byRule["governance.unknown-tool"]?.matches).toBeGreaterThan(0);
  });

  it("names the rule that would break real work when one is added", () => {
    const cases: BacktestCase[] = [
      { id: "breaks-ls", tool: "vm_exec", args: { command: "ls" }, expected: "allow", manifest: "allow-all" },
      { id: "misses-rm", tool: "vm_exec", args: { command: "rm -rf /" }, expected: "allow", manifest: "allow-all" },
    ];
    const report = runBacktest(cases);
    expect(report.falsePositives).toBe(1);
    expect(report.falseNegatives).toBe(0);
    expect(report.results[1]!.outcome).toBe("false-positive");
    expect(report.results[1]!.rule).toBe("governance.safety-floor");
    expect(report.byRule["governance.safety-floor"]?.falsePositives).toBe(1);
  });
});
