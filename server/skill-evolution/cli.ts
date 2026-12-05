import { readFileSync, writeFileSync } from "node:fs";
import { emptySim, loadSim, parseSimMarkdown, renderSimMarkdown, saveSim } from "../sim-memory/index.ts";
import { runGepaEvolution } from "./gepa.ts";
import { reflectiveMutations } from "./mutations.ts";
import { addProposal, applyProposal, loadProposalLog, rejectProposal, saveProposalLog, type GepaProposalLog } from "./proposals.ts";
import { EVALUATOR_PROMPT_TASKS, scoreCandidate } from "./tasks.ts";

/** Parsed CLI arguments. `target` and `proposals` are absent in the Markdown-only modes. */
export interface GepaCliArgs {
  /** File holding the text to evolve. */
  target?: string;
  /** SIM JSON file the run records into. Created when missing. */
  sim: string;
  /** Proposal log JSON file. Created when missing. */
  proposals?: string;
  maxRounds?: number;
  candidatesPerRound?: number;
  /** When set, apply this proposal id instead of running a loop. */
  apply?: string;
  /** When set, reject this proposal id instead of running a loop. */
  reject?: string;
  /** When set, write the Markdown view of the SIM ledger to this file. */
  markdownOut?: string;
  /** When set, apply this edited Markdown file back to the SIM JSON. */
  markdownIn?: string;
}

const USAGE =
  "Usage: gepa-evolve --target <file> --sim <file> --proposals <file> [--rounds N] [--candidates N] [--markdown-out <file>]\n" +
  "       gepa-evolve --target <file> --sim <file> --proposals <file> --apply <GEPA-N>\n" +
  "       gepa-evolve --target <file> --sim <file> --proposals <file> --reject <GEPA-N>\n" +
  "       gepa-evolve --sim <file> --markdown-out <file>\n" +
  "       gepa-evolve --sim <file> --markdown-in <file>";

function flagValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value`);
  return value;
}

function intValue(argv: readonly string[], flag: string): number | undefined {
  const raw = flagValue(argv, flag);
  if (raw === undefined) return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed)) throw new Error(`${flag} must be a whole number, got "${raw}"`);
  return parsed;
}

/** Parses argv (without the node/script entries). Throws on bad input. */
export function parseGepaArgs(argv: readonly string[]): GepaCliArgs {
  const known = new Set([
    "--target",
    "--sim",
    "--proposals",
    "--rounds",
    "--candidates",
    "--apply",
    "--reject",
    "--markdown-out",
    "--markdown-in",
  ]);
  for (const entry of argv) {
    if (entry.startsWith("--") && !known.has(entry)) throw new Error(`unknown flag "${entry}"\n${USAGE}`);
  }
  const target = flagValue(argv, "--target");
  const sim = flagValue(argv, "--sim");
  const proposals = flagValue(argv, "--proposals");
  const apply = flagValue(argv, "--apply");
  const reject = flagValue(argv, "--reject");
  const markdownOut = flagValue(argv, "--markdown-out");
  const markdownIn = flagValue(argv, "--markdown-in");
  if (apply && reject) throw new Error("use --apply or --reject, not both");
  if (markdownOut && markdownIn) throw new Error("use --markdown-out or --markdown-in, not both");
  if ((apply || reject) && (markdownOut || markdownIn)) {
    throw new Error("--markdown-out and --markdown-in cannot be combined with --apply or --reject");
  }
  if (markdownOut || markdownIn) {
    if (!sim) throw new Error(`--sim is required\n${USAGE}`);
  } else if (!target || !sim || !proposals) {
    throw new Error(`--target, --sim and --proposals are all required\n${USAGE}`);
  }
  return {
    target,
    sim: sim!,
    proposals,
    maxRounds: intValue(argv, "--rounds"),
    candidatesPerRound: intValue(argv, "--candidates"),
    apply,
    reject,
    markdownOut,
    markdownIn,
  };
}

function loadSimOrEmpty(path: string): ReturnType<typeof emptySim> {
  try {
    return loadSim(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptySim();
    throw error;
  }
}

function loadLogOrEmpty(path: string): GepaProposalLog {
  return loadProposalLog(path) ?? { nextId: 1, proposals: [] };
}

/** Runs one evolution loop and records the winner as a proposal. Returns the report text. */
export async function runGepaCli(args: GepaCliArgs): Promise<string> {
  if (!args.target || !args.proposals) throw new Error("--target and --proposals are required to run an evolution");
  const baseline = readFileSync(args.target, "utf8");
  if (baseline.trim().length === 0) throw new Error(`target file "${args.target}" is empty`);
  const sim = loadSimOrEmpty(args.sim);
  const result = await runGepaEvolution({
    targetName: "evaluator-prompt",
    baseline,
    tasks: EVALUATOR_PROMPT_TASKS,
    scorer: scoreCandidate,
    proposer: reflectiveMutations,
    sim,
    domain: "gepa/evaluator-prompt",
    files: [args.target],
    maxRounds: args.maxRounds,
    candidatesPerRound: args.candidatesPerRound,
  });
  saveSim(args.sim, result.sim);
  const lines = [
    `GEPA evolution: evaluator-prompt`,
    `Baseline: ${result.baselineScore.passed}/${result.baselineScore.total}`,
    ...result.rounds.map((round) =>
      round.score === null
        ? `Round ${round.round}: no candidate evaluated (${round.rejected.join("; ")})`
        : `Round ${round.round}: ${round.score.passed}/${round.score.total} — ${round.candidate?.rationale ?? ""}`,
    ),
    result.stoppedEarly === "perfect" ? "Stopped early: perfect score." : "",
  ];
  if (result.improved) {
    const log = loadLogOrEmpty(args.proposals);
    const added = addProposal(log, {
      targetName: "evaluator-prompt",
      targetFile: args.target,
      winnerText: result.winner,
      baselineText: baseline,
      baselinePassed: result.baselineScore.passed,
      winnerPassed: result.winnerScore.passed,
      total: result.baselineScore.total,
      rounds: result.rounds.length,
      simPath: args.sim,
    });
    saveProposalLog(args.proposals, added.log);
    lines.push(
      `Winner: ${result.winnerScore.passed}/${result.winnerScore.total} — proposed as ${added.proposal.id}.`,
      `Nothing was applied. Review ${added.proposal.id} in ${args.proposals}, then apply it with --apply ${added.proposal.id}.`,
    );
  } else {
    lines.push("No round beat the baseline — no proposal recorded. Baseline kept as the winner.");
  }
  if (args.markdownOut) {
    writeFileSync(args.markdownOut, renderSimMarkdown(result.sim), "utf8");
    lines.push(`Markdown view: ${args.markdownOut}.`);
  }
  return lines.filter((line) => line.length > 0).join("\n");
}

/** Applies a proposed winner to the target file. Returns the report text. */
export function applyGepaProposal(args: GepaCliArgs): string {
  if (!args.apply) throw new Error("--apply needs a proposal id");
  if (!args.target || !args.proposals) throw new Error("--target and --proposals are required to apply a proposal");
  const log = loadLogOrEmpty(args.proposals);
  const proposal = log.proposals.find((entry) => entry.id === args.apply);
  if (!proposal) throw new Error(`unknown proposal id "${args.apply}"`);
  if (proposal.status !== "proposed") throw new Error(`proposal ${args.apply} is ${proposal.status}, not proposed`);
  if (proposal.targetFile !== args.target) {
    throw new Error(`proposal ${args.apply} targets "${proposal.targetFile}", not "${args.target}"`);
  }
  const current = readFileSync(args.target, "utf8");
  if (current !== proposal.baselineText) {
    throw new Error(
      `target file "${args.target}" no longer matches the text the proposal was built from — re-run the evolution instead of applying`,
    );
  }
  const backupFile = `${args.target}.gepa-bak`;
  writeFileSync(backupFile, current, "utf8");
  writeFileSync(args.target, proposal.winnerText, "utf8");
  const applied = applyProposal(log, args.apply, backupFile);
  saveProposalLog(args.proposals, applied.log);
  return [
    `Applied ${args.apply} to ${args.target}.`,
    `Score: ${proposal.baselinePassed}/${proposal.total} -> ${proposal.winnerPassed}/${proposal.total}.`,
    `Backup of the previous text: ${backupFile}.`,
  ].join("\n");
}

/** Rejects a proposal. Returns the report text. */
export function rejectGepaProposal(args: GepaCliArgs): string {
  if (!args.reject) throw new Error("--reject needs a proposal id");
  if (!args.proposals) throw new Error("--proposals is required to reject a proposal");
  const log = loadLogOrEmpty(args.proposals);
  const rejected = rejectProposal(log, args.reject);
  saveProposalLog(args.proposals, rejected.log);
  return `Rejected ${args.reject}. It stays in ${args.proposals} as rejected and can never be applied.`;
}

/** Renders the SIM ledger as Markdown into a file. Returns the report text. */
export function renderSimMarkdownFile(args: GepaCliArgs): string {
  if (!args.markdownOut) throw new Error("--markdown-out needs a file");
  const sim = loadSimOrEmpty(args.sim);
  writeFileSync(args.markdownOut, renderSimMarkdown(sim), "utf8");
  return `Wrote the Markdown view of ${args.sim} to ${args.markdownOut}.`;
}

/** Applies an edited Markdown file back to the SIM JSON. The JSON is untouched when the Markdown is malformed. */
export function applySimMarkdown(args: GepaCliArgs): string {
  if (!args.markdownIn) throw new Error("--markdown-in needs a file");
  const sim = parseSimMarkdown(readFileSync(args.markdownIn, "utf8"));
  saveSim(args.sim, sim);
  return `Applied ${args.markdownIn} to ${args.sim} (${sim.problems.length} problems).`;
}

/** Dispatches run / apply / reject / Markdown render / Markdown apply from parsed args. Returns the report text. */
export async function dispatchGepaCli(args: GepaCliArgs): Promise<string> {
  if (args.apply) return applyGepaProposal(args);
  if (args.reject) return rejectGepaProposal(args);
  if (args.markdownIn) return applySimMarkdown(args);
  if (args.markdownOut && !args.target) return renderSimMarkdownFile(args);
  return runGepaCli(args);
}
