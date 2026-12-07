import { nextProblemId, type SimAttempt, type SimMemory, type SimProblem } from "./sim.ts";

export interface OpenAttemptInput {
  /** Root-cause hypothesis, in the proposer's own words. Identical text reuses the existing problem. */
  problemName: string;
  round: number;
  sample: string;
  /** What the edit changes and why. */
  what: string;
  files: readonly string[];
  /** Failures the edit is predicted to fix, recorded before evaluation. */
  predicted: readonly string[];
  domain: string;
}

export interface AttemptOutcome {
  fixed: readonly string[];
  missed: readonly string[];
  passed: number;
  total: number;
}

export interface OpenAttemptResult {
  sim: SimMemory;
  problemId: string;
  attemptIndex: number;
}

function problemByName(sim: SimMemory, name: string): SimProblem | undefined {
  return sim.problems.find((problem) => problem.name === name);
}

/**
 * Records the chosen candidate for a round, with its predictions, before evaluation.
 * Rejected candidates are never recorded. A problem whose name matches exactly reuses
 * the existing entry; any other name opens a new problem.
 */
export function openAttempt(sim: SimMemory, input: OpenAttemptInput): OpenAttemptResult {
  if (input.problemName.length === 0) throw new Error("problemName must not be empty");
  const attempt: SimAttempt = {
    round: input.round,
    sample: input.sample,
    accepted: true,
    backfilled: false,
    what: input.what,
    files: input.files,
    predicted: input.predicted,
    fixed: [],
    missed: [],
    passed: 0,
    total: 0,
    domain: input.domain,
  };
  const existing = problemByName(sim, input.problemName);
  if (existing) {
    const problems = sim.problems.map((problem) =>
      problem.id === existing.id ? { ...problem, attempts: [...problem.attempts, attempt] } : problem,
    );
    return { sim: { ...sim, problems }, problemId: existing.id, attemptIndex: existing.attempts.length };
  }
  const problem: SimProblem = {
    id: nextProblemId(sim),
    name: input.problemName,
    opened_round: input.round,
    attempts: [attempt],
  };
  return {
    sim: { ...sim, next_id: sim.next_id + 1, problems: [...sim.problems, problem] },
    problemId: problem.id,
    attemptIndex: 0,
  };
}

/**
 * Records what the chosen candidate actually did, after evaluation.
 * A regression is recorded the same way as a success: the attempt stays in the ledger.
 */
export function closeAttempt(sim: SimMemory, problemId: string, attemptIndex: number, outcome: AttemptOutcome): SimMemory {
  const problem = sim.problems.find((entry) => entry.id === problemId);
  if (!problem) throw new Error(`unknown problem id "${problemId}"`);
  const attempt = problem.attempts[attemptIndex];
  if (!attempt) throw new Error(`problem ${problemId} has no attempt ${attemptIndex}`);
  if (attempt.total !== 0) throw new Error(`problem ${problemId} attempt ${attemptIndex} already has an outcome`);
  if (outcome.total < 1 || outcome.passed < 0 || outcome.passed > outcome.total) {
    throw new Error("outcome total must be 1 or more and passed must be between 0 and total");
  }
  const closed: SimAttempt = { ...attempt, fixed: outcome.fixed, missed: outcome.missed, passed: outcome.passed, total: outcome.total };
  const problems = sim.problems.map((entry) =>
    entry.id === problemId
      ? { ...entry, attempts: entry.attempts.map((item, index) => (index === attemptIndex ? closed : item)) }
      : entry,
  );
  return { ...sim, problems };
}

export interface MergeProblemResult {
  sim: SimMemory;
  /** The surviving problem id the incoming entry now means. */
  mergedInto: string;
}

/**
 * Merges an incoming problem into the ledger. An entry whose root-cause text matches
 * an existing problem folds into it with all attempts preserved; any other entry is added.
 * A merged id is recorded in aliases so older references still resolve.
 */
export function mergeProblem(sim: SimMemory, incoming: SimProblem): MergeProblemResult {
  const existing = problemByName(sim, incoming.name);
  if (existing) {
    const problems = sim.problems.map((problem) =>
      problem.id === existing.id ? { ...problem, attempts: [...problem.attempts, ...incoming.attempts] } : problem,
    );
    const aliases =
      incoming.id === existing.id ? sim.aliases : { ...sim.aliases, [incoming.id]: existing.id };
    return { sim: { ...sim, aliases, problems }, mergedInto: existing.id };
  }
  if (sim.problems.some((problem) => problem.id === incoming.id)) {
    const reissued: SimProblem = { ...incoming, id: nextProblemId(sim) };
    return {
      sim: {
        ...sim,
        next_id: sim.next_id + 1,
        aliases: { ...sim.aliases, [incoming.id]: reissued.id },
        problems: [...sim.problems, reissued],
      },
      mergedInto: reissued.id,
    };
  }
  return { sim: { ...sim, problems: [...sim.problems, incoming] }, mergedInto: incoming.id };
}

/** Merges every problem from another ledger into this one, in order. */
export function mergeSim(sim: SimMemory, incoming: SimMemory): SimMemory {
  let merged = sim;
  for (const problem of incoming.problems) {
    merged = mergeProblem(merged, problem).sim;
  }
  return merged;
}

/** A mutable handle over one ledger for an optimizer loop. Unwired foundation: no live caller yet. */
export interface SimHandle {
  readonly memory: SimMemory;
  /** The complete memory, rendered for a prompt. */
  render(): string;
  openAttempt(input: OpenAttemptInput): OpenAttemptResult;
  closeAttempt(problemId: string, attemptIndex: number, outcome: AttemptOutcome): void;
  mergeProblem(incoming: SimProblem): MergeProblemResult;
}

export function createSimHandle(initial: SimMemory, render: (sim: SimMemory) => string): SimHandle {
  let current = initial;
  return {
    get memory() {
      return current;
    },
    render() {
      return render(current);
    },
    openAttempt(input: OpenAttemptInput) {
      const result = openAttempt(current, input);
      current = result.sim;
      return result;
    },
    closeAttempt(problemId: string, attemptIndex: number, outcome: AttemptOutcome) {
      current = closeAttempt(current, problemId, attemptIndex, outcome);
    },
    mergeProblem(incoming: SimProblem) {
      const result = mergeProblem(current, incoming);
      current = result.sim;
      return result;
    },
  };
}
