/**
 * Vote@3 verify mode for code tasks (Wang et al. self-consistency, arXiv:2203.11171,
 * plus the execution verifier from the AGI multi-agent research note): sample N
 * candidate solutions, run each through build/test, and keep the majority-verified
 * one. When no candidate passes, feed the failing test output back and regenerate,
 * for at most three rounds in total. The loop never calls a model or a test runner
 * itself: both are injected, so the selection logic is testable without a live
 * model and the mode stays out of the default single-shot path.
 *
 * The mode is off by default. Callers opt in per task by passing a
 * {@link VoteVerifyMode} with `enabled: true`, or per setting by storing one.
 * Verification is execution only: a candidate passes when the injected verifier
 * says its tests pass, never because a model judged it. Nothing in this loop
 * touches the governance gate: generated code is a string until the caller
 * applies it through the normal tool path, so the destructive-action pins in
 * `server/governance/pins.ts` still apply to anything the code does.
 */
export const VOTE_VERIFY_SAMPLES = 3;
export const VOTE_VERIFY_MAX_ROUNDS = 3;
export const VOTE_VERIFY_TEMPERATURE = 0.7;

export interface VoteVerifyMode {
  enabled: boolean;
  samples: number;
  maxRounds: number;
}

/** Off by default; vote@3 with at most three generate-verify-repair rounds when enabled. */
export const VOTE_VERIFY_DEFAULT: VoteVerifyMode = Object.freeze({
  enabled: false,
  samples: VOTE_VERIFY_SAMPLES,
  maxRounds: VOTE_VERIFY_MAX_ROUNDS,
});

export function voteVerifyEnabled(mode: VoteVerifyMode | undefined): boolean {
  return mode?.enabled ?? VOTE_VERIFY_DEFAULT.enabled;
}

export interface GeneratedCode {
  code: string;
  promptTokens: number;
  completionTokens: number;
}

/** A model call supplied by the caller: prompt in, generated code plus token counts out. */
export type CodeGenerator = (prompt: string, temperature: number) => Promise<GeneratedCode>;

/** The execution verdict for one candidate: its build/tests passed or not, with the raw output. */
export interface Verification {
  passed: boolean;
  output: string;
}

/** A build/test run supplied by the caller: candidate code in, execution verdict out. */
export type CodeVerifier = (code: string) => Promise<Verification>;

export interface VoteVerifyCandidate {
  code: string;
  /** Repair rounds already spent before this candidate was generated: 0 in round one. */
  repairRounds: number;
  verification: Verification;
}

export interface VoteVerifyRound {
  round: number;
  candidates: readonly VoteVerifyCandidate[];
  selectedIndex: number | null;
}

export interface VoteVerifyResult {
  passed: boolean;
  code: string | null;
  /** Rounds actually run, 1 to maxRounds. */
  roundsUsed: number;
  generations: number;
  verifications: number;
  promptTokens: number;
  completionTokens: number;
  history: readonly VoteVerifyRound[];
}

export interface RunVoteVerifyArgs {
  task: string;
  generate: CodeGenerator;
  verify: CodeVerifier;
  samples?: number;
  maxRounds?: number;
  temperature?: number;
  /** Builds the round 2+ prompt from the task, the failed code and its test output. */
  buildRepairPrompt?: (task: string, code: string, failureOutput: string) => string;
}

/** Pulls the first fenced code block out of a reply, or the whole reply when there is none. */
export function extractCodeBlock(reply: string): string {
  const fenced = /```(?:js|javascript|ts|typescript)?\s*\n?([\s\S]*?)```/u.exec(reply);
  return (fenced?.[1] ?? reply).trim();
}

/** Code identity for voting: whitespace is not a difference between two solutions. */
export function normalizeCode(code: string): string {
  return code.replace(/\s+/gu, " ").trim();
}

/**
 * Picks the majority-verified candidate: the passing solution whose normalized
 * code appears most often. Ties break toward the fewest repair rounds, then the
 * earliest candidate. Returns null when no candidate passed.
 */
export function selectVerified(candidates: readonly VoteVerifyCandidate[]): VoteVerifyCandidate | null {
  const passing = candidates.filter((candidate) => candidate.verification.passed);
  if (passing.length === 0) return null;
  const groups = new Map<string, { candidate: VoteVerifyCandidate; count: number; firstIndex: number }>();
  for (const [index, candidate] of passing.entries()) {
    const key = normalizeCode(candidate.code);
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { candidate, count: 1, firstIndex: index });
  }
  const ranked = [...groups.values()].sort((a, b) =>
    b.count - a.count ||
    a.candidate.repairRounds - b.candidate.repairRounds ||
    a.firstIndex - b.firstIndex,
  );
  return ranked[0]?.candidate ?? null;
}

export function defaultRepairPrompt(task: string, code: string, failureOutput: string): string {
  return [
    "The previous attempt failed its tests. Fix the code so all tests pass.",
    "",
    "Task:",
    task,
    "",
    "Previous code:",
    "```js",
    code,
    "```",
    "",
    "Test output:",
    failureOutput,
    "",
    "Reply with only the corrected JavaScript code in a single ```js fenced block.",
  ].join("\n");
}

/** Samples N candidates, keeps the majority-verified one, and repairs for at most maxRounds rounds. */
export async function runVoteVerify(args: RunVoteVerifyArgs): Promise<VoteVerifyResult> {
  const samples = args.samples ?? VOTE_VERIFY_SAMPLES;
  if (samples < 1) throw new Error("samples must be 1 or more");
  const maxRounds = args.maxRounds ?? VOTE_VERIFY_MAX_ROUNDS;
  if (maxRounds < 1) throw new Error("maxRounds must be 1 or more");
  const temperature = args.temperature ?? VOTE_VERIFY_TEMPERATURE;
  const buildRepairPrompt = args.buildRepairPrompt ?? defaultRepairPrompt;
  const history: VoteVerifyRound[] = [];
  let promptTokens = 0;
  let completionTokens = 0;
  let generations = 0;
  let verifications = 0;
  let prompt = args.task;
  for (let round = 1; round <= maxRounds; round += 1) {
    const candidates: VoteVerifyCandidate[] = [];
    for (let sample = 0; sample < samples; sample += 1) {
      let code = "";
      let failedGeneration: string | null = null;
      try {
        const generated = await args.generate(prompt, temperature);
        code = generated.code;
        promptTokens += generated.promptTokens;
        completionTokens += generated.completionTokens;
      } catch (error) {
        failedGeneration = error instanceof Error ? error.message : String(error);
      }
      generations += 1;
      let verification: Verification;
      if (failedGeneration !== null) {
        verification = { passed: false, output: `generation failed: ${failedGeneration}` };
      } else {
        try {
          verification = await args.verify(code);
          verifications += 1;
        } catch (error) {
          verification = { passed: false, output: `verification failed: ${error instanceof Error ? error.message : String(error)}` };
        }
      }
      candidates.push({ code, repairRounds: round - 1, verification });
    }
    const selected = selectVerified(candidates);
    const selectedIndex = selected === null ? null : candidates.indexOf(selected);
    history.push({ round, candidates, selectedIndex });
    if (selected !== null) {
      return {
        passed: true,
        code: selected.code,
        roundsUsed: round,
        generations,
        verifications,
        promptTokens,
        completionTokens,
        history,
      };
    }
    const firstFailure = candidates[0];
    if (round < maxRounds && firstFailure !== undefined) {
      prompt = buildRepairPrompt(args.task, firstFailure.code, firstFailure.verification.output);
    }
  }
  return {
    passed: false,
    code: null,
    roundsUsed: maxRounds,
    generations,
    verifications,
    promptTokens,
    completionTokens,
    history,
  };
}
