import { describe, expect, it } from "vitest";

import { EVALUATOR_PROMPT_BASELINE, EVALUATOR_PROMPT_TASKS, scoreCandidate } from "./tasks.ts";

describe("scoreCandidate", () => {
  it("scores the sparse baseline 0/6", () => {
    const score = scoreCandidate(EVALUATOR_PROMPT_BASELINE, EVALUATOR_PROMPT_TASKS);
    expect(score.passed).toBe(0);
    expect(score.total).toBe(6);
    expect(score.perTask).toEqual([false, false, false, false, false, false]);
    expect(score.notes).toHaveLength(6);
  });

  it("scores a prompt carrying every element 6/6", () => {
    const full = [EVALUATOR_PROMPT_BASELINE, ...EVALUATOR_PROMPT_TASKS.map((task) => task.element)].join(" ");
    const score = scoreCandidate(full, EVALUATOR_PROMPT_TASKS);
    expect(score.passed).toBe(6);
    expect(score.notes).toEqual([]);
  });

  it("scores a partial prompt and notes only the failures", () => {
    const partial = `${EVALUATOR_PROMPT_BASELINE} ${EVALUATOR_PROMPT_TASKS[0].element} ${EVALUATOR_PROMPT_TASKS[1].element}`;
    const score = scoreCandidate(partial, EVALUATOR_PROMPT_TASKS);
    expect(score.passed).toBe(2);
    expect(score.perTask).toEqual([true, true, false, false, false, false]);
    expect(score.notes).toHaveLength(4);
    expect(score.notes[0]).toContain("threshold");
  });
});
