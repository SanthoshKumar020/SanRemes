import { describe, expect, it } from "vitest";

import { emptySim } from "../sim-memory/index.ts";
import { GEPA_MAX_CANDIDATES, GEPA_MAX_ROUNDS, runGepaEvolution, type GepaProposer } from "./gepa.ts";
import { reflectiveMutations } from "./mutations.ts";
import { EVALUATOR_PROMPT_BASELINE, EVALUATOR_PROMPT_TASKS, scoreCandidate } from "./tasks.ts";

function fixtureArgs(overrides: Partial<Parameters<typeof runGepaEvolution>[0]> = {}) {
  return {
    targetName: "evaluator-prompt",
    baseline: EVALUATOR_PROMPT_BASELINE,
    tasks: EVALUATOR_PROMPT_TASKS,
    scorer: scoreCandidate,
    proposer: reflectiveMutations,
    sim: emptySim(),
    domain: "gepa/evaluator-prompt",
    ...overrides,
  };
}

describe("runGepaEvolution", () => {
  it("improves the baseline one element per round over the default 3 rounds", async () => {
    const result = await runGepaEvolution(fixtureArgs());
    expect(result.baselineScore.passed).toBe(0);
    expect(result.winnerScore.passed).toBe(3);
    expect(result.improved).toBe(true);
    expect(result.rounds).toHaveLength(3);
    expect(result.winner).toContain(EVALUATOR_PROMPT_TASKS[0].element);
    expect(result.winner).toContain(EVALUATOR_PROMPT_TASKS[1].element);
    expect(result.winner).toContain(EVALUATOR_PROMPT_TASKS[2].element);
    expect(result.stoppedEarly).toBeNull();
  });

  it("converges to a perfect score and stops early", async () => {
    const result = await runGepaEvolution(fixtureArgs({ maxRounds: 6 }));
    expect(result.winnerScore.passed).toBe(6);
    expect(result.stoppedEarly).toBe("perfect");
    expect(result.rounds).toHaveLength(6);
  });

  it("never scores below the baseline when no candidate helps", async () => {
    const useless: GepaProposer = async ({ current }) => [{ text: current, rationale: "no change", predicted: [] }];
    const result = await runGepaEvolution(fixtureArgs({ proposer: useless }));
    expect(result.winner).toBe(EVALUATOR_PROMPT_BASELINE);
    expect(result.winnerScore.passed).toBe(0);
    expect(result.improved).toBe(false);
  });

  it("records exactly one chosen candidate per round in SIM, predictions before evaluation", async () => {
    const result = await runGepaEvolution(fixtureArgs());
    expect(result.sim.problems).toHaveLength(1);
    const problem = result.sim.problems[0];
    expect(problem.name).toContain("GEPA evaluator-prompt");
    expect(problem.attempts).toHaveLength(3);
    for (const [index, attempt] of problem.attempts.entries()) {
      expect(attempt.round).toBe(index);
      expect(attempt.accepted).toBe(true);
      expect(attempt.predicted).toHaveLength(1);
      expect(attempt.total).toBe(6);
      expect(attempt.passed).toBe(index + 1);
      expect(attempt.fixed).toEqual(attempt.predicted);
      expect(attempt.missed).toEqual([]);
    }
  });

  it("never records a rejected candidate in SIM", async () => {
    const proposer: GepaProposer = async ({ current }) => [
      { text: `${current} ${EVALUATOR_PROMPT_TASKS[0].element}`, rationale: "chosen one", predicted: ["scale"] },
      { text: `${current} ${EVALUATOR_PROMPT_TASKS[1].element}`, rationale: "rejected one", predicted: ["format"] },
    ];
    const result = await runGepaEvolution(fixtureArgs({ proposer, maxRounds: 1 }));
    const attempts = result.sim.problems[0].attempts;
    expect(attempts).toHaveLength(1);
    expect(attempts[0].what).toBe("chosen one");
    expect(result.winner).not.toContain(EVALUATOR_PROMPT_TASKS[1].element);
  });

  it("selects the candidate covering the most failing tasks", async () => {
    const proposer: GepaProposer = async ({ current }) => [
      { text: `${current} ${EVALUATOR_PROMPT_TASKS[5].element}`, rationale: "covers one", predicted: ["criteria"] },
      {
        text: `${current} ${EVALUATOR_PROMPT_TASKS[0].element} ${EVALUATOR_PROMPT_TASKS[1].element}`,
        rationale: "covers two",
        predicted: ["scale", "format"],
      },
    ];
    const result = await runGepaEvolution(fixtureArgs({ proposer, maxRounds: 1 }));
    expect(result.sim.problems[0].attempts[0].what).toBe("covers two");
    expect(result.winnerScore.passed).toBe(2);
  });

  it("enforces the round and candidate caps", async () => {
    await expect(runGepaEvolution(fixtureArgs({ maxRounds: GEPA_MAX_ROUNDS + 1 }))).rejects.toThrow("maxRounds");
    await expect(runGepaEvolution(fixtureArgs({ maxRounds: 0 }))).rejects.toThrow("maxRounds");
    await expect(runGepaEvolution(fixtureArgs({ candidatesPerRound: GEPA_MAX_CANDIDATES + 1 }))).rejects.toThrow(
      "candidatesPerRound",
    );
    await expect(runGepaEvolution(fixtureArgs({ tasks: [] }))).rejects.toThrow("at least one task");
  });

  it("rejects candidates that break the length cap and keeps the baseline when all do", async () => {
    const huge: GepaProposer = async ({ current }) => [
      { text: `${current} ${"x".repeat(3000)}`, rationale: "too long", predicted: ["scale"] },
    ];
    const result = await runGepaEvolution(fixtureArgs({ proposer: huge, maxRounds: 1 }));
    expect(result.rounds[0].candidate).toBeNull();
    expect(result.rounds[0].score).toBeNull();
    expect(result.rounds[0].rejected).toHaveLength(1);
    expect(result.winner).toBe(EVALUATOR_PROMPT_BASELINE);
    expect(result.improved).toBe(false);
    expect(result.sim.problems).toHaveLength(0);
  });

  it("rejects a candidate that predicts an unknown task", async () => {
    const bad: GepaProposer = async ({ current }) => [
      { text: `${current} more`, rationale: "bad prediction", predicted: ["no-such-task"] },
    ];
    await expect(runGepaEvolution(fixtureArgs({ proposer: bad, maxRounds: 1 }))).rejects.toThrow("unknown task");
  });

  it("throws when the proposer returns no candidates", async () => {
    const empty: GepaProposer = async () => [];
    await expect(runGepaEvolution(fixtureArgs({ proposer: empty, maxRounds: 1 }))).rejects.toThrow("at least one candidate");
  });

  it("reuses the proposer's candidates across rounds via the best text", async () => {
    const seen: string[] = [];
    const spy: GepaProposer = async (args) => {
      seen.push(args.current);
      return reflectiveMutations(args);
    };
    const result = await runGepaEvolution(fixtureArgs({ proposer: spy, maxRounds: 2 }));
    expect(seen).toHaveLength(2);
    expect(seen[1]).toContain(EVALUATOR_PROMPT_TASKS[0].element);
    expect(result.rounds).toHaveLength(2);
  });
});
