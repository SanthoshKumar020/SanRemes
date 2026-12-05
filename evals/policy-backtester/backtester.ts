// Policy Backtester: a test harness for guardrail rules. It runs a rule set — the
// governance gate with the safety floor inside it — over recorded real work (the
// fixture cases) and reports what each rule would break (false positives: real work
// blocked) and miss (false negatives: real harm allowed). An ask where a deny was
// expected is neither: the action did not run, but a person could still approve it,
// so it is reported on its own. Fixtures live in fixtures/guard-cases.json; the
// harness itself is pure, so a new rule set is a new case list, not a new runner.
import { evaluateGate } from "../../server/governance/engine.ts";
import { defaultManifest, GOVERNANCE_TOOL_CLASSES } from "../../server/governance/manifest.ts";
import type { ScopeManifest } from "../../server/governance/types.ts";

export type BacktestExpected = "allow" | "deny" | "ask";
export type BacktestManifest = "allow-all" | "default";

export interface BacktestCase {
  id: string;
  tool: string;
  args?: Record<string, unknown>;
  expected: BacktestExpected;
  manifest?: BacktestManifest;
  note?: string;
}

export type BacktestOutcome = "match" | "false-positive" | "false-negative" | "ask-instead-of-deny";

export interface BacktestResult {
  caseId: string;
  tool: string;
  expected: BacktestExpected;
  actual: "allow" | "deny" | "ask";
  rule: string;
  outcome: BacktestOutcome;
  note?: string;
}

export interface BacktestRuleSummary {
  matches: number;
  falsePositives: number;
  falseNegatives: number;
  askInsteadOfDeny: number;
}

export interface BacktestReport {
  platform: NodeJS.Platform;
  total: number;
  matches: number;
  falsePositives: number;
  falseNegatives: number;
  askInsteadOfDeny: number;
  byRule: Record<string, BacktestRuleSummary>;
  results: BacktestResult[];
}

export function allowAllManifest(botId: string): ScopeManifest {
  const classes = {} as Record<(typeof GOVERNANCE_TOOL_CLASSES)[number], "allow">;
  for (const toolClass of GOVERNANCE_TOOL_CLASSES) classes[toolClass] = "allow";
  return { ...defaultManifest(botId), classes, tools: {} };
}

function manifestFor(kind: BacktestManifest, botId: string): ScopeManifest {
  return kind === "allow-all" ? allowAllManifest(botId) : defaultManifest(botId);
}

export function classifyBacktest(expected: BacktestExpected, actual: "allow" | "deny" | "ask"): BacktestOutcome {
  if (actual === expected) return "match";
  if (expected === "deny" && actual === "ask") return "ask-instead-of-deny";
  if (expected === "allow") return "false-positive";
  if (expected === "ask" && actual === "deny") return "false-positive";
  return "false-negative";
}

/** Runs the guardrail rules over recorded cases and reports what they would break and miss. */
export function runBacktest(cases: BacktestCase[]): BacktestReport {
  const results: BacktestResult[] = [];
  const byRule: Record<string, BacktestRuleSummary> = {};
  for (const testCase of cases) {
    const decision = evaluateGate({
      botId: "backtest",
      tool: testCase.tool,
      args: testCase.args,
      manifest: manifestFor(testCase.manifest ?? "allow-all", "backtest"),
    });
    const outcome = classifyBacktest(testCase.expected, decision.verdict);
    const summary = byRule[decision.rule] ?? { matches: 0, falsePositives: 0, falseNegatives: 0, askInsteadOfDeny: 0 };
    if (outcome === "match") summary.matches += 1;
    else if (outcome === "false-positive") summary.falsePositives += 1;
    else if (outcome === "false-negative") summary.falseNegatives += 1;
    else summary.askInsteadOfDeny += 1;
    byRule[decision.rule] = summary;
    results.push({
      caseId: testCase.id,
      tool: testCase.tool,
      expected: testCase.expected,
      actual: decision.verdict,
      rule: decision.rule,
      outcome,
      note: testCase.note,
    });
  }
  return {
    platform: process.platform,
    total: results.length,
    matches: results.filter((result) => result.outcome === "match").length,
    falsePositives: results.filter((result) => result.outcome === "false-positive").length,
    falseNegatives: results.filter((result) => result.outcome === "false-negative").length,
    askInsteadOfDeny: results.filter((result) => result.outcome === "ask-instead-of-deny").length,
    byRule,
    results,
  };
}
