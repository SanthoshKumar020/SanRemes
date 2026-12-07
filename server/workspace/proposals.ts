// Staged workspace proposals: the files a bot wants to write, with the hash
// each file had when the person reviewed it. Nothing is written from a
// proposal until its card is approved; the staged copy is what the resolver
// re-checks before it writes.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { WorkspaceProposalFile, WorkspaceProposalStatus, WorkspaceProposalSummary } from "../../shared/workspace.ts";
import { writeFileAtomic } from "../atomic.ts";

const FILE = "workspace-proposals.json";

/** At most 10 files and 256 KiB of new content per proposal: a card shows all
 * of what it would save, or it isn't offered. */
export const MAX_PROPOSAL_FILES = 10;
export const MAX_PROPOSAL_BYTES = 256 * 1024;

export interface WorkspaceProposal {
  proposalId: string;
  requestId: string;
  companyId: string;
  threadId: string;
  botId: string;
  root: string;
  files: WorkspaceProposalFile[];
  status: WorkspaceProposalStatus;
  createdAt: number;
}

export interface WorkspaceProposalStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  proposals: WorkspaceProposal[];
}

const emptyFile = (): StoredFile => ({ proposals: [] });

function isProposal(value: unknown): value is WorkspaceProposal {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<WorkspaceProposal>;
  return typeof record.proposalId === "string" && typeof record.requestId === "string" && typeof record.companyId === "string"
    && typeof record.threadId === "string" && typeof record.root === "string" && Array.isArray(record.files);
}

export class WorkspaceProposalStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: WorkspaceProposalStoreDeps) {
    this.dir = deps.dataDir;
    this.now = deps.now ?? Date.now;
  }

  private path(): string {
    return join(this.dir, FILE);
  }

  private read(): StoredFile {
    if (this.cache) return this.cache;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(readFileSync(this.path(), "utf8")) as unknown;
    } catch {
      parsed = null;
    }
    const file = parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as StoredFile).proposals)
      && (parsed as StoredFile).proposals.every(isProposal)
      ? (parsed as StoredFile)
      : emptyFile();
    this.cache = file;
    return file;
  }

  private write(file: StoredFile): void {
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.path(), `${JSON.stringify(file, null, 2)}\n`);
    this.cache = file;
  }

  create(input: {
    companyId: string;
    threadId: string;
    botId: string;
    root: string;
    files: WorkspaceProposalFile[];
  }): WorkspaceProposal {
    const proposal: WorkspaceProposal = {
      proposalId: randomUUID(),
      requestId: `workspace-apply-${randomUUID()}`,
      companyId: input.companyId,
      threadId: input.threadId,
      botId: input.botId,
      root: input.root,
      files: input.files.map((file) => ({ ...file })),
      status: "pending",
      createdAt: this.now(),
    };
    const file = this.read();
    file.proposals.push(proposal);
    this.write(file);
    return structuredClone(proposal);
  }

  get(proposalId: string): WorkspaceProposal | null {
    const found = this.read().proposals.find((proposal) => proposal.proposalId === proposalId);
    return found ? structuredClone(found) : null;
  }

  getByRequestId(requestId: string): WorkspaceProposal | null {
    const found = this.read().proposals.find((proposal) => proposal.requestId === requestId);
    return found ? structuredClone(found) : null;
  }

  list(companyId: string): WorkspaceProposalSummary[] {
    return this.read().proposals
      .map((proposal, index) => ({ proposal, index }))
      .filter(({ proposal }) => proposal.companyId === companyId)
      .sort((a, b) => b.proposal.createdAt - a.proposal.createdAt || b.index - a.index)
      .map(({ proposal }) => ({
        proposalId: proposal.proposalId,
        requestId: proposal.requestId,
        status: proposal.status,
        files: proposal.files.map((file) => ({ path: file.path })),
        createdAt: proposal.createdAt,
        threadId: proposal.threadId,
      }));
  }

  setStatus(proposalId: string, status: WorkspaceProposalStatus): WorkspaceProposal | null {
    const file = this.read();
    const record = file.proposals.find((proposal) => proposal.proposalId === proposalId);
    if (!record) return null;
    record.status = status;
    this.write(file);
    return structuredClone(record);
  }
}
