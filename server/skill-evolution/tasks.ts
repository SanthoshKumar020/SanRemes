/** One check a candidate prompt or skill text must satisfy. */
export interface GepaTask {
  /** Stable id, such as "scale". */
  id: string;
  /** What the candidate must demonstrate, in plain words. */
  requirement: string;
  /** Substring that must appear in the candidate text for the task to pass. */
  marker: string;
  /** Sentence the reflective proposer appends to satisfy this task. */
  element: string;
}

/** The score of one candidate against the task set. */
export interface GepaScore {
  passed: number;
  total: number;
  /** Per-task pass/fail, in task order. */
  perTask: readonly boolean[];
  /** One human-readable note per failed task, in task order. Empty when all pass. */
  notes: readonly string[];
}

/** Scores a candidate text against the task set. Pure and deterministic. */
export function scoreCandidate(candidateText: string, tasks: readonly GepaTask[]): GepaScore {
  const lowered = candidateText.toLowerCase();
  const perTask = tasks.map((task) => lowered.includes(task.marker.toLowerCase()));
  const notes = tasks.filter((_task, index) => !perTask[index]).map((task) => `missing: ${task.requirement}`);
  return { passed: perTask.filter(Boolean).length, total: tasks.length, perTask, notes };
}

/** The built-in fixture task set: the rubric for an evaluator prompt. */
export const EVALUATOR_PROMPT_TASKS: readonly GepaTask[] = [
  {
    id: "scale",
    requirement: "states the 0 to 1 scoring scale",
    marker: "0 to 1",
    element: "Score on a scale from 0 to 1.",
  },
  {
    id: "format",
    requirement: "names the output format (score plus notes)",
    marker: "score and notes",
    element: "Reply with a score and notes.",
  },
  {
    id: "threshold",
    requirement: "names the pass threshold",
    marker: "pass at 0.8",
    element: "An output must pass at 0.8.",
  },
  {
    id: "ambiguity",
    requirement: "tells the evaluator what to do when the output is ambiguous",
    marker: "ambiguous",
    element: "When the output is ambiguous, score it low and say why.",
  },
  {
    id: "evidence",
    requirement: "requires evidence for the score",
    marker: "evidence",
    element: "Cite evidence from the output for the score.",
  },
  {
    id: "criteria",
    requirement: "requires judging against each named criterion",
    marker: "each criterion",
    element: "Judge against each criterion in turn.",
  },
];

/** The deliberately sparse starting prompt the fixture set evolves. Scores 0/6. */
export const EVALUATOR_PROMPT_BASELINE = "Judge the output against the criteria and give a score.";
