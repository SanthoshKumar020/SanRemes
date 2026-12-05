import { describe, expect, it } from "vitest";

import { feedbackFromFailures, reflectiveMutations } from "./mutations.ts";
import { EVALUATOR_PROMPT_BASELINE, EVALUATOR_PROMPT_TASKS } from "./tasks.ts";

function proposerArgs(current: string, failing: string[], candidatesPerRound = 4) {
  return {
    baseline: EVALUATOR_PROMPT_BASELINE,
    current,
    tasks: EVALUATOR_PROMPT_TASKS,
    failing,
    feedback: [],
    simText: "",
    candidatesPerRound,
  };
}

describe("reflectiveMutations", () => {
  it("generates one candidate per failing task, up to the cap", () => {
    const candidates = reflectiveMutations(
      proposerArgs(EVALUATOR_PROMPT_BASELINE, ["scale", "format", "threshold", "ambiguity", "evidence"], 4),
    );
    expect(candidates).toHaveLength(4);
    expect(candidates[0].predicted).toEqual(["scale"]);
    expect(candidates[0].text).toContain(EVALUATOR_PROMPT_TASKS[0].element);
    expect(candidates[3].predicted).toEqual(["ambiguity"]);
  });

  it("skips a failing task whose element is already present", () => {
    const current = `${EVALUATOR_PROMPT_BASELINE} ${EVALUATOR_PROMPT_TASKS[0].element}`;
    const candidates = reflectiveMutations(proposerArgs(current, ["scale", "format"], 4));
    expect(candidates).toHaveLength(1);
    expect(candidates[0].predicted).toEqual(["format"]);
  });

  it("returns the current text unchanged when no mutation applies", () => {
    const candidates = reflectiveMutations(proposerArgs(EVALUATOR_PROMPT_BASELINE, [], 4));
    expect(candidates).toHaveLength(1);
    expect(candidates[0].text).toBe(EVALUATOR_PROMPT_BASELINE);
    expect(candidates[0].predicted).toEqual([]);
  });

  it("is deterministic: the same feedback yields the same variants", () => {
    const args = proposerArgs(EVALUATOR_PROMPT_BASELINE, ["scale", "format"], 4);
    expect(reflectiveMutations(args)).toEqual(reflectiveMutations(args));
  });
});

describe("feedbackFromFailures", () => {
  it("maps failed task ids to their notes", () => {
    const feedback = feedbackFromFailures(EVALUATOR_PROMPT_TASKS, ["scale", "evidence"], ["missing: a", "missing: b"]);
    expect(feedback).toEqual([
      { taskId: "scale", note: "missing: a" },
      { taskId: "evidence", note: "missing: b" },
    ]);
  });
});
