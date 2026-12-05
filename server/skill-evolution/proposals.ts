import { readFileSync, writeFileSync } from "node:fs";

/** One proposed evolution, awaiting an explicit apply or reject. */
export interface GepaProposal {
  /** Stable id such as "GEPA-1". */
  id: string;
  targetName: string;
  targetFile: string;
  winnerText: string;
  baselineText: string;
  baselinePassed: number;
  winnerPassed: number;
  total: number;
  rounds: number;
  simPath: string;
  status: "proposed" | "applied" | "rejected";
  createdAt: string;
  appliedAt?: string;
  /** Path of the backup written when the proposal was applied. */
  backupFile?: string;
}

/** The on-disk proposal log. */
export interface GepaProposalLog {
  nextId: number;
  proposals: readonly GepaProposal[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses and validates a proposal log. Throws on any shape violation. */
export function parseProposalLog(value: unknown): GepaProposalLog {
  if (!isRecord(value)) throw new Error("proposal log must be an object");
  const { nextId, proposals } = value;
  if (typeof nextId !== "number" || !Number.isInteger(nextId) || nextId < 1) {
    throw new Error("proposal log nextId must be a positive integer");
  }
  if (!Array.isArray(proposals)) throw new Error("proposal log proposals must be an array");
  const parsed = proposals.map((entry) => parseProposal(entry));
  const ids = new Set<string>();
  for (const proposal of parsed) {
    if (ids.has(proposal.id)) throw new Error(`proposal id "${proposal.id}" is used twice`);
    ids.add(proposal.id);
  }
  return { nextId, proposals: parsed };
}

function parseProposal(value: unknown): GepaProposal {
  if (!isRecord(value)) throw new Error("proposal must be an object");
  const { id, targetName, targetFile, winnerText, baselineText, baselinePassed, winnerPassed, total, rounds, simPath, status, createdAt, appliedAt, backupFile } = value;
  if (typeof id !== "string" || id.length === 0) throw new Error("proposal id must be a non-empty string");
  if (typeof targetName !== "string" || targetName.length === 0) throw new Error("proposal targetName must not be empty");
  if (typeof targetFile !== "string" || targetFile.length === 0) throw new Error("proposal targetFile must not be empty");
  if (typeof winnerText !== "string" || winnerText.length === 0) throw new Error("proposal winnerText must not be empty");
  if (typeof baselineText !== "string") throw new Error("proposal baselineText must be a string");
  if (typeof baselinePassed !== "number" || !Number.isInteger(baselinePassed) || baselinePassed < 0) {
    throw new Error("proposal baselinePassed must be a non-negative integer");
  }
  if (typeof winnerPassed !== "number" || !Number.isInteger(winnerPassed) || winnerPassed < 0) {
    throw new Error("proposal winnerPassed must be a non-negative integer");
  }
  if (typeof total !== "number" || !Number.isInteger(total) || total < 1) {
    throw new Error("proposal total must be a positive integer");
  }
  if (typeof rounds !== "number" || !Number.isInteger(rounds) || rounds < 0) {
    throw new Error("proposal rounds must be a non-negative integer");
  }
  if (typeof simPath !== "string" || simPath.length === 0) throw new Error("proposal simPath must not be empty");
  if (status !== "proposed" && status !== "applied" && status !== "rejected") {
    throw new Error('proposal status must be "proposed", "applied" or "rejected"');
  }
  if (typeof createdAt !== "string" || createdAt.length === 0) throw new Error("proposal createdAt must not be empty");
  if (appliedAt !== undefined && typeof appliedAt !== "string") throw new Error("proposal appliedAt must be a string");
  if (backupFile !== undefined && typeof backupFile !== "string") throw new Error("proposal backupFile must be a string");
  return {
    id,
    targetName,
    targetFile,
    winnerText,
    baselineText,
    baselinePassed,
    winnerPassed,
    total,
    rounds,
    simPath,
    status,
    createdAt,
    ...(appliedAt !== undefined ? { appliedAt } : {}),
    ...(backupFile !== undefined ? { backupFile } : {}),
  };
}

/** An empty log for a first run. */
export function emptyProposalLog(): GepaProposalLog {
  return { nextId: 1, proposals: [] };
}

/** Loads a proposal log. Returns null when the file does not exist. */
export function loadProposalLog(path: string): GepaProposalLog | null {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error("proposal log is not valid JSON");
  }
  return parseProposalLog(parsed);
}

/** Saves a proposal log with stable formatting. */
export function saveProposalLog(path: string, log: GepaProposalLog): void {
  writeFileSync(path, `${JSON.stringify(log, null, 2)}\n`, "utf8");
}

export interface AddProposalInput {
  targetName: string;
  targetFile: string;
  winnerText: string;
  baselineText: string;
  baselinePassed: number;
  winnerPassed: number;
  total: number;
  rounds: number;
  simPath: string;
}

export interface AddProposalResult {
  log: GepaProposalLog;
  proposal: GepaProposal;
}

/** Appends a proposal in "proposed" state. Nothing is applied by adding. */
export function addProposal(log: GepaProposalLog, input: AddProposalInput): AddProposalResult {
  const proposal: GepaProposal = {
    id: `GEPA-${log.nextId}`,
    ...input,
    status: "proposed",
    createdAt: new Date().toISOString(),
  };
  return { log: { nextId: log.nextId + 1, proposals: [...log.proposals, proposal] }, proposal };
}

export interface ProposalTransitionResult {
  log: GepaProposalLog;
  proposal: GepaProposal;
}

function findProposal(log: GepaProposalLog, id: string): GepaProposal {
  const proposal = log.proposals.find((entry) => entry.id === id);
  if (!proposal) throw new Error(`unknown proposal id "${id}"`);
  return proposal;
}

function replaceProposal(log: GepaProposalLog, next: GepaProposal): GepaProposalLog {
  return {
    ...log,
    proposals: log.proposals.map((entry) => (entry.id === next.id ? next : entry)),
  };
}

/**
 * Marks a proposal applied. Only a proposal still in "proposed" state can be
 * applied; applying twice, or applying a rejected proposal, throws. The file
 * write itself happens in the CLI, which records the backup path here.
 */
export function applyProposal(log: GepaProposalLog, id: string, backupFile: string): ProposalTransitionResult {
  const proposal = findProposal(log, id);
  if (proposal.status !== "proposed") throw new Error(`proposal ${id} is ${proposal.status}, not proposed`);
  const applied: GepaProposal = { ...proposal, status: "applied", appliedAt: new Date().toISOString(), backupFile };
  return { log: replaceProposal(log, applied), proposal: applied };
}

/** Marks a proposal rejected. Only a proposal still in "proposed" state can be rejected. */
export function rejectProposal(log: GepaProposalLog, id: string): ProposalTransitionResult {
  const proposal = findProposal(log, id);
  if (proposal.status !== "proposed") throw new Error(`proposal ${id} is ${proposal.status}, not proposed`);
  const rejected: GepaProposal = { ...proposal, status: "rejected" };
  return { log: replaceProposal(log, rejected), proposal: rejected };
}
