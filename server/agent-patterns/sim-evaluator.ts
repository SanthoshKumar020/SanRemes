import { evaluateOptimize, type Evaluation, type EvaluateOptimizeResult } from "./evaluator-optimizer.ts";
import { buildProposerPrompt, buildSelectorPrompt, renderSim } from "../sim-memory/prompts.ts";
import { createSimHandle } from "../sim-memory/record.ts";
import type { SimMemory } from "../sim-memory/sim.ts";

/** One candidate edit the proposer offers the selector, citing its root cause. */
export interface SimCandidate {
  problemName: string;
  what: string;
  files: readonly string[];
  /** Failures this candidate is predicted to fix. */
  predicted: readonly string[];
}

/** An evaluation that also says which predicted failures were fixed and which were missed, so the
 * ledger records outcomes per failure instead of one pass/fail for the whole attempt. */
export interface SimEvaluation extends Evaluation {
  fixed?: readonly string[];
  missed?: readonly string[];
}

export interface EvaluateOptimizeWithSimArgs<T> {
  /** The ledger the optimizer learns from across runs; returned updated. */
  sim: SimMemory;
  /** What the optimizer is trying to improve. */
  task: string;
  /** Failures the candidates must address. */
  failures: readonly string[];
  /** How many candidates the proposer offers. Defaults to 3. */
  candidateCount?: number;
  criteria: readonly string[];
  /** The score an output must reach. 0 to 1. */
  threshold: number;
  /** How many improve-and-retry rounds run after the first evaluation. Defaults to 2. */
  maxIterations?: number;
  /** The proposer: given the complete memory, the task and the failures, offer candidates. */
  propose: (prompt: string) => Promise<readonly SimCandidate[]>;
  /** The selector: given the complete memory, the task, the failures and the candidates, pick one by index. */
  select: (prompt: string) => Promise<number>;
  /** Builds the first output from the chosen candidate. */
  initial: (candidate: SimCandidate) => T | Promise<T>;
  evaluate: (output: T, criteria: readonly string[]) => SimEvaluation | Promise<SimEvaluation>;
  improve: (output: T, evaluation: Evaluation) => T | Promise<T>;
  /** Provenance recorded on every attempt: the domain, benchmark and policy model behind it. */
  domain: string;
  /** Identifier of the evaluation sample the attempts are judged on. */
  sample: string;
}

export interface EvaluateOptimizeWithSimResult<T> {
  result: EvaluateOptimizeResult<T>;
  /** The ledger with every round's chosen candidate recorded, failures included. */
  sim: SimMemory;
}

function renderCandidate(candidate: SimCandidate): string {
  return `${candidate.problemName} — ${candidate.what} (files: ${candidate.files.length > 0 ? candidate.files.join(", ") : "none"}; predicted to fix: ${candidate.predicted.length > 0 ? candidate.predicted.join(", ") : "none"})`;
}

/** The evaluator-optimizer with SIM as its memory: the proposer and the selector both see the complete
 * ledger, only the chosen candidate is recorded each round, its predictions are written before evaluation
 * and its outcomes after — including failures, so a later round learns from what did not work. */
export async function evaluateOptimizeWithSim<T>(args: EvaluateOptimizeWithSimArgs<T>): Promise<EvaluateOptimizeWithSimResult<T>> {
  const handle = createSimHandle(args.sim, renderSim);
  const candidates = await args.propose(buildProposerPrompt({
    sim: handle.memory,
    task: args.task,
    failures: args.failures,
    candidateCount: args.candidateCount ?? 3,
  }));
  if (candidates.length === 0) throw new Error("the proposer returned no candidates");
  const chosenIndex = await args.select(buildSelectorPrompt({
    sim: handle.memory,
    task: args.task,
    failures: args.failures,
    candidates: candidates.map(renderCandidate),
  }));
  if (!Number.isInteger(chosenIndex) || chosenIndex < 0 || chosenIndex >= candidates.length) {
    throw new Error("the selector chose an unknown candidate");
  }
  const chosen = candidates[chosenIndex]!;
  if (chosen.problemName.length === 0) throw new Error("the chosen candidate names no root cause");
  let round = 0;
  let pendingPredicted: readonly string[] = chosen.predicted;
  const result = await evaluateOptimize({
    initial: () => args.initial(chosen),
    criteria: args.criteria,
    threshold: args.threshold,
    maxIterations: args.maxIterations,
    evaluate: async (output, criteria): Promise<Evaluation> => {
      const opened = handle.openAttempt({
        problemName: chosen.problemName,
        round,
        sample: args.sample,
        what: chosen.what,
        files: chosen.files,
        predicted: pendingPredicted,
        domain: args.domain,
      });
      const evaluation = await args.evaluate(output, criteria);
      const fixed = evaluation.fixed ?? (evaluation.passed ? pendingPredicted : []);
      const missed = evaluation.missed ?? (evaluation.passed ? [] : pendingPredicted);
      handle.closeAttempt(opened.problemId, opened.attemptIndex, {
        fixed,
        missed,
        passed: evaluation.passed ? 1 : 0,
        total: 1,
      });
      pendingPredicted = missed;
      round += 1;
      return { score: evaluation.score, passed: evaluation.passed, notes: evaluation.notes };
    },
    improve: args.improve,
  });
  return { result, sim: handle.memory };
}
