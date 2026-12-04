import type { SimAttempt, SimMemory, SimProblem } from "./sim.ts";

/** The eight rules the proposer and the selector both work under. */
export const SIM_RULES: readonly string[] = [
  "Treat every entry as prior experience from earlier optimization rounds, not as a fact about the current run.",
  "Check the domain, benchmark and policy model behind each entry before trusting it; evidence from a different domain, benchmark or model is weaker.",
  "When an existing diagnosis explains the failure, start from it instead of proposing a new one.",
  "Reuse an entry's rationale, then reassess it after a benchmark or model change before relying on it.",
  "Revise, replace or override an earlier conclusion when new evidence contradicts it.",
  "Revisit a direction that was already tested only when there is new evidence for it.",
  "When no existing entry explains the failure, create a new entry and name the root cause in the proposal.",
  "Weight task-specific evidence less when both the benchmark and the model have changed.",
];

function renderAttempt(attempt: SimAttempt): string {
  const outcome =
    attempt.total === 0
      ? "outcome not recorded yet"
      : `fixed ${attempt.fixed.length > 0 ? attempt.fixed.join(", ") : "none"}; missed ${attempt.missed.length > 0 ? attempt.missed.join(", ") : "none"}; score ${attempt.passed}/${attempt.total}`;
  return [
    `  - round ${attempt.round}, sample ${attempt.sample}, ${attempt.accepted ? "chosen" : "not chosen"}${attempt.backfilled ? ", backfilled" : ""}, domain ${attempt.domain}`,
    `    what: ${attempt.what}`,
    `    files: ${attempt.files.length > 0 ? attempt.files.join(", ") : "none"}`,
    `    predicted to fix: ${attempt.predicted.length > 0 ? attempt.predicted.join(", ") : "none"}`,
    `    ${outcome}`,
  ].join("\n");
}

function renderProblem(problem: SimProblem): string {
  const lines = [
    `${problem.id}: ${problem.name} (opened round ${problem.opened_round})`,
    ...problem.attempts.map(renderAttempt),
  ];
  return lines.join("\n");
}

/** Renders the complete memory as text. Nothing is retrieved, ranked or truncated. */
export function renderSim(sim: SimMemory): string {
  const lines = [`Self-Improvement Memory (carried from: ${sim.carried_from ?? "this run"})`];
  const aliasEntries = Object.entries(sim.aliases);
  if (aliasEntries.length > 0) {
    lines.push(`Merged entries: ${aliasEntries.map(([from, to]) => `${from} -> ${to}`).join(", ")}`);
  }
  if (sim.problems.length === 0) {
    lines.push("No problems recorded yet.");
  } else {
    lines.push(...sim.problems.map(renderProblem));
  }
  return lines.join("\n");
}

function renderRules(): string {
  return SIM_RULES.map((rule, index) => `${index + 1}. ${rule}`).join("\n");
}

export interface ProposerPromptArgs {
  sim: SimMemory;
  /** What the optimizer is trying to improve. */
  task: string;
  /** Failures the candidates must address. */
  failures: readonly string[];
  /** How many candidates to propose. */
  candidateCount: number;
}

export interface SelectorPromptArgs {
  sim: SimMemory;
  /** What the optimizer is trying to improve. */
  task: string;
  /** Failures the candidates must address. */
  failures: readonly string[];
  /** Candidate edits to choose between, each citing a root cause. */
  candidates: readonly string[];
}

/** Builds the proposer's system prompt: the complete memory, the eight rules, and the citation requirement. */
export function buildProposerPrompt(args: ProposerPromptArgs): string {
  if (args.candidateCount < 1) throw new Error("candidateCount must be 1 or more");
  return [
    "You propose edits to the harness: the prompts, tools, control flow and checks around a frozen task model.",
    "",
    renderSim(args.sim),
    "",
    "Rules for using this memory:",
    renderRules(),
    "",
    `Task: ${args.task}`,
    `Failures to address: ${args.failures.length > 0 ? args.failures.join("; ") : "none reported"}`,
    "",
    `Propose exactly ${args.candidateCount} candidate edits. Each candidate must cite an existing root cause by its problem id, or name a new root cause when nothing recorded explains the failure. For each candidate, state what changes, which files it touches, and which failures it is predicted to fix.`,
  ].join("\n");
}

/** Builds the selector's system prompt: the complete memory, the eight rules, and the one-choice requirement. */
export function buildSelectorPrompt(args: SelectorPromptArgs): string {
  if (args.candidates.length < 1) throw new Error("at least one candidate is required");
  return [
    "You select exactly one candidate edit to apply this round.",
    "",
    renderSim(args.sim),
    "",
    "Rules for using this memory:",
    renderRules(),
    "",
    `Task: ${args.task}`,
    `Failures to address: ${args.failures.length > 0 ? args.failures.join("; ") : "none reported"}`,
    "",
    "Candidates:",
    ...args.candidates.map((candidate, index) => `${index + 1}. ${candidate}`),
    "",
    "Choose exactly one candidate. Prefer a candidate whose root cause already explains the failure and whose earlier attempts fixed what they predicted. Reject a candidate that repeats a direction already tested without new evidence. Only the chosen candidate is recorded; the rest are discarded.",
  ].join("\n");
}
