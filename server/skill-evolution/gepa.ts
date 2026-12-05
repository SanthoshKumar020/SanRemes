import { createSimHandle, renderSim, type SimMemory } from "../sim-memory/index.ts";
import type { GepaScore, GepaTask } from "./tasks.ts";

/** One candidate variant of the text being evolved. */
export interface GepaCandidate {
  /** The full replacement text. */
  text: string;
  /** Why this variant, in the proposer's words. */
  rationale: string;
  /** Task ids this variant is predicted to fix, named before evaluation. */
  predicted: readonly string[];
}

/** Reflective feedback from a round's failures, handed to the next round's proposer. */
export interface GepaFeedback {
  taskId: string;
  note: string;
}

/** What the proposer receives each round. */
export interface GepaProposerArgs {
  /** The starting text the run is trying to beat. */
  baseline: string;
  /** The best text so far; variants build on this. */
  current: string;
  tasks: readonly GepaTask[];
  /** Task ids the current text still fails, in task order. */
  failing: readonly string[];
  /** Reflective feedback from the previous round's failures. Empty on round 0. */
  feedback: readonly GepaFeedback[];
  /** The complete SIM, rendered for the proposer. */
  simText: string;
  /** How many candidates to propose this round. */
  candidatesPerRound: number;
}

/** Proposes candidate variants. An LLM proposer and the deterministic reflective proposer share this shape. */
export type GepaProposer = (args: GepaProposerArgs) => GepaCandidate[] | Promise<GepaCandidate[]>;

/** Scores a candidate text against the task set. Must be deterministic. */
export type GepaScorer = (candidateText: string, tasks: readonly GepaTask[]) => GepaScore;

/** The outcome of one evolution round. */
export interface GepaRoundResult {
  round: number;
  /** The selector's chosen candidate, or null when every candidate broke the length cap. */
  candidate: GepaCandidate | null;
  /** The chosen candidate's score, or null when no candidate was evaluated. */
  score: GepaScore | null;
  /** SIM problem the round's attempt was recorded under, or null when nothing was recorded. */
  problemId: string | null;
  /** Candidates dropped by the length cap, with the reason each was dropped. */
  rejected: readonly string[];
}

/** Hard caps on a run. Defaults are smaller. */
export const GEPA_MAX_ROUNDS = 10;
export const GEPA_MAX_CANDIDATES = 8;

export interface GepaRunArgs {
  /** What is being evolved, such as "evaluator-prompt". */
  targetName: string;
  /** The starting text the run is trying to beat. */
  baseline: string;
  tasks: readonly GepaTask[];
  scorer: GepaScorer;
  proposer: GepaProposer;
  /** The ledger the run records into. Returned updated. */
  sim: SimMemory;
  /** Provenance recorded on every attempt, such as "gepa/evaluator-prompt". */
  domain: string;
  /** Files the edit touches, recorded on every attempt. Defaults to []. */
  files?: readonly string[];
  /** Rounds to run. Defaults to 3. Hard cap 10. */
  maxRounds?: number;
  /** Candidates proposed per round. Defaults to 4. Hard cap 8. */
  candidatesPerRound?: number;
  /** Candidates longer than this are dropped before selection. Defaults to 2000. */
  maxCandidateLength?: number;
}

export interface GepaRunResult {
  /** The best text found, or the baseline when no round beat it. Never scores below the baseline. */
  winner: string;
  baselineScore: GepaScore;
  winnerScore: GepaScore;
  /** True when a round beat the baseline. False means the run proposes nothing new. */
  improved: boolean;
  rounds: readonly GepaRoundResult[];
  /** The ledger with every round's chosen candidate recorded. */
  sim: SimMemory;
  /** Why the loop stopped before the round budget ran out, or null. */
  stoppedEarly: "perfect" | null;
}

function failingTaskIds(tasks: readonly GepaTask[], score: GepaScore): string[] {
  return tasks.filter((_task, index) => !score.perTask[index]).map((task) => task.id);
}

function feedbackFor(score: GepaScore, tasks: readonly GepaTask[]): GepaFeedback[] {
  return failingTaskIds(tasks, score).map((taskId, index) => ({
    taskId,
    note: score.notes[index] ?? `missing: ${taskId}`,
  }));
}

/**
 * Runs one GEPA-style evolution: propose, select, evaluate, reflect, repeat.
 * One candidate is selected per round and recorded in SIM — predictions are
 * written before evaluation, the outcome after — and rejected candidates are
 * never recorded. The winner is the best observed score across rounds; when
 * no round beats the baseline the winner is the baseline itself.
 */
export async function runGepaEvolution(args: GepaRunArgs): Promise<GepaRunResult> {
  if (args.tasks.length === 0) throw new Error("at least one task is required");
  if (typeof args.baseline !== "string" || args.baseline.length === 0) throw new Error("baseline must not be empty");
  const maxRounds = args.maxRounds ?? 3;
  if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > GEPA_MAX_ROUNDS) {
    throw new Error(`maxRounds must be between 1 and ${GEPA_MAX_ROUNDS}`);
  }
  const candidatesPerRound = args.candidatesPerRound ?? 4;
  if (!Number.isInteger(candidatesPerRound) || candidatesPerRound < 1 || candidatesPerRound > GEPA_MAX_CANDIDATES) {
    throw new Error(`candidatesPerRound must be between 1 and ${GEPA_MAX_CANDIDATES}`);
  }
  const maxCandidateLength = args.maxCandidateLength ?? 2000;
  if (!Number.isInteger(maxCandidateLength) || maxCandidateLength < 100) {
    throw new Error("maxCandidateLength must be 100 or more");
  }
  const files = args.files ?? [];
  const problemName = `GEPA ${args.targetName}: prompt misses required elements`;
  const handle = createSimHandle(args.sim, renderSim);
  const baselineScore = args.scorer(args.baseline, args.tasks);
  let best = { text: args.baseline, score: baselineScore };
  let feedback: GepaFeedback[] = [];
  const rounds: GepaRoundResult[] = [];
  let stoppedEarly: "perfect" | null = null;

  for (let round = 0; round < maxRounds; round += 1) {
    const failing = failingTaskIds(args.tasks, best.score);
    const proposed = await args.proposer({
      baseline: args.baseline,
      current: best.text,
      tasks: args.tasks,
      failing,
      feedback,
      simText: handle.render(),
      candidatesPerRound,
    });
    if (!Array.isArray(proposed) || proposed.length === 0) throw new Error("proposer must return at least one candidate");
    const taskIds = new Set(args.tasks.map((task) => task.id));
    for (const candidate of proposed) {
      if (typeof candidate.text !== "string" || candidate.text.length === 0) {
        throw new Error("every candidate must have non-empty text");
      }
      for (const predicted of candidate.predicted) {
        if (!taskIds.has(predicted)) throw new Error(`candidate predicts unknown task "${predicted}"`);
      }
    }
    const rejected: string[] = [];
    const admissible = proposed.filter((candidate, index) => {
      if (candidate.text.length > maxCandidateLength) {
        rejected.push(`candidate ${index + 1} exceeds the ${maxCandidateLength}-character cap (${candidate.text.length})`);
        return false;
      }
      return true;
    });
    if (admissible.length === 0) {
      rounds.push({ round, candidate: null, score: null, problemId: null, rejected });
      feedback = [{ taskId: "", note: `every candidate exceeded the ${maxCandidateLength}-character cap` }];
      continue;
    }
    const selected = [...admissible].sort((a, b) => {
      const cover = (candidate: GepaCandidate): number =>
        candidate.predicted.filter((taskId) => failing.includes(taskId)).length;
      return cover(b) - cover(a);
    })[0];
    const opened = handle.openAttempt({
      problemName,
      round,
      sample: args.targetName,
      what: selected.rationale,
      files,
      predicted: selected.predicted,
      domain: args.domain,
    });
    const score = args.scorer(selected.text, args.tasks);
    const passedIds = args.tasks.filter((_task, index) => score.perTask[index]).map((task) => task.id);
    handle.closeAttempt(opened.problemId, opened.attemptIndex, {
      fixed: selected.predicted.filter((taskId) => passedIds.includes(taskId)),
      missed: selected.predicted.filter((taskId) => !passedIds.includes(taskId)),
      passed: score.passed,
      total: score.total,
    });
    rounds.push({ round, candidate: selected, score, problemId: opened.problemId, rejected });
    if (score.passed > best.score.passed) best = { text: selected.text, score };
    feedback = feedbackFor(score, args.tasks);
    if (score.passed === score.total) {
      stoppedEarly = "perfect";
      break;
    }
  }

  return {
    winner: best.text,
    baselineScore,
    winnerScore: best.score,
    improved: best.score.passed > baselineScore.passed,
    rounds,
    sim: handle.memory,
    stoppedEarly,
  };
}
