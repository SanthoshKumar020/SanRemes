export interface Evaluation {
  /** 0 to 1. */
  score: number;
  passed: boolean;
  notes: readonly string[];
}

export interface EvaluateOptimizeArgs<T> {
  /** The first draft, or a function that produces it. */
  initial: T | (() => T | Promise<T>);
  criteria: readonly string[];
  /** The score an output must reach. 0 to 1. */
  threshold: number;
  /** How many improve-and-retry rounds run after the first evaluation. Defaults to 2. */
  maxIterations?: number;
  evaluate: (output: T, criteria: readonly string[]) => Evaluation | Promise<Evaluation>;
  improve: (output: T, evaluation: Evaluation) => T | Promise<T>;
}

export interface EvaluateOptimizeResult<T> {
  output: T;
  score: number;
  passed: boolean;
  /** Improve-and-retry rounds actually run. */
  iterations: number;
  history: readonly Evaluation[];
}

/** Generates, scores, and improves until the score passes the threshold or the iteration budget runs out. */
export async function evaluateOptimize<T>(args: EvaluateOptimizeArgs<T>): Promise<EvaluateOptimizeResult<T>> {
  if (args.threshold < 0 || args.threshold > 1) throw new Error("threshold must be between 0 and 1");
  const maxIterations = args.maxIterations ?? 2;
  if (maxIterations < 0) throw new Error("maxIterations must be 0 or more");
  let output = typeof args.initial === "function" ? await (args.initial as () => T | Promise<T>)() : args.initial;
  const history: Evaluation[] = [];
  let evaluation = await args.evaluate(output, args.criteria);
  history.push(evaluation);
  let iterations = 0;
  const isPassing = (candidate: Evaluation): boolean => candidate.passed || candidate.score >= args.threshold;
  while (!isPassing(evaluation) && iterations < maxIterations) {
    output = await args.improve(output, evaluation);
    evaluation = await args.evaluate(output, args.criteria);
    history.push(evaluation);
    iterations += 1;
  }
  return { output, score: evaluation.score, passed: isPassing(evaluation), iterations, history };
}
