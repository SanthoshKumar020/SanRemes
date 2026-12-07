import { describe, expect, it } from "vitest";

import { buildProposerPrompt, buildSelectorPrompt, renderSim, SIM_RULES } from "./prompts.ts";
import { emptySim, type SimMemory } from "./sim.ts";

function simWithAttempts(): SimMemory {
  return {
    next_id: 2,
    carried_from: "v0.1.38/copilot",
    aliases: { P6: "P5" },
    problems: [
      {
        id: "P1",
        name: "Windows paths break the fixture runner",
        opened_round: 1,
        attempts: [
          {
            round: 1,
            sample: "fixture-runner",
            accepted: true,
            backfilled: false,
            what: "Normalize paths to posix before comparing",
            files: ["server/testing/fixture.ts"],
            predicted: ["win-path-1"],
            fixed: ["win-path-1"],
            missed: [],
            passed: 5,
            total: 5,
            domain: "workspace/v0.1.38/copilot",
          },
          {
            round: 2,
            sample: "fixture-runner",
            accepted: true,
            backfilled: false,
            what: "Retry the path comparison once on mismatch",
            files: ["server/testing/fixture.ts"],
            predicted: ["win-path-2"],
            fixed: [],
            missed: ["win-path-2"],
            passed: 3,
            total: 5,
            domain: "workspace/v0.1.38/copilot",
          },
        ],
      },
    ],
  };
}

describe("renderSim", () => {
  it("renders the complete memory with every attempt", () => {
    const rendered = renderSim(simWithAttempts());
    expect(rendered).toContain("P1: Windows paths break the fixture runner");
    expect(rendered).toContain("Normalize paths to posix before comparing");
    expect(rendered).toContain("Retry the path comparison once on mismatch");
    expect(rendered).toContain("P6 -> P5");
    expect(rendered).toContain("carried from: v0.1.38/copilot");
    expect(rendered).toContain("score 3/5");
  });

  it("says so when nothing is recorded yet", () => {
    expect(renderSim(emptySim())).toContain("No problems recorded yet.");
  });
});

describe("SIM_RULES", () => {
  it("carries the eight rules from the paper", () => {
    expect(SIM_RULES).toHaveLength(8);
    expect(SIM_RULES[6]).toContain("create a new entry");
    expect(SIM_RULES[7]).toContain("both the benchmark and the model");
  });
});

describe("buildProposerPrompt", () => {
  it("contains the complete memory, the rules and the citation requirement", () => {
    const prompt = buildProposerPrompt({
      sim: simWithAttempts(),
      task: "Make the fixture runner green on Windows",
      failures: ["win-path-2"],
      candidateCount: 5,
    });
    expect(prompt).toContain("P1: Windows paths break the fixture runner");
    expect(prompt).toContain("Retry the path comparison once on mismatch");
    expect(prompt).toContain("1. Treat every entry as prior experience");
    expect(prompt).toContain("Propose exactly 5 candidate edits");
    expect(prompt).toContain("cite an existing root cause by its problem id");
  });

  it("rejects a candidate count below 1", () => {
    expect(() =>
      buildProposerPrompt({ sim: emptySim(), task: "t", failures: [], candidateCount: 0 }),
    ).toThrow("candidateCount must be 1 or more");
  });
});

describe("buildSelectorPrompt", () => {
  it("contains the complete memory, the rules and the one-choice requirement", () => {
    const prompt = buildSelectorPrompt({
      sim: simWithAttempts(),
      task: "Make the fixture runner green on Windows",
      failures: ["win-path-2"],
      candidates: ["Retry the path comparison once on mismatch", "Skip Windows paths in fixtures"],
    });
    expect(prompt).toContain("P1: Windows paths break the fixture runner");
    expect(prompt).toContain("8. Weight task-specific evidence less");
    expect(prompt).toContain("1. Retry the path comparison once on mismatch");
    expect(prompt).toContain("2. Skip Windows paths in fixtures");
    expect(prompt).toContain("Choose exactly one candidate");
    expect(prompt).toContain("Only the chosen candidate is recorded");
  });

  it("rejects an empty candidate list", () => {
    expect(() =>
      buildSelectorPrompt({ sim: emptySim(), task: "t", failures: [], candidates: [] }),
    ).toThrow("at least one candidate is required");
  });
});
