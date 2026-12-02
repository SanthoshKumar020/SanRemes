// Comments on diff lines: one small file-backed store per proposal, keyed
// by proposal, path and line. Posting also drops the comment into the room
// thread; that part lives in the route, this store only keeps the record.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { WorkspaceComment } from "../../shared/workspace.ts";
import { writeFileAtomic } from "../atomic.ts";

const FILE = "workspace-comments.json";

export interface WorkspaceCommentStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  comments: WorkspaceComment[];
}

const emptyFile = (): StoredFile => ({ comments: [] });

function isComment(value: unknown): value is WorkspaceComment {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<WorkspaceComment>;
  return typeof record.id === "string" && typeof record.proposalId === "string" && typeof record.path === "string"
    && typeof record.line === "number" && typeof record.author === "string" && typeof record.text === "string"
    && typeof record.createdAt === "number";
}

export class WorkspaceCommentStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: WorkspaceCommentStoreDeps) {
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
    const file = parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as StoredFile).comments)
      && (parsed as StoredFile).comments.every(isComment)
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

  add(input: { proposalId: string; path: string; line: number; author: string; text: string }): WorkspaceComment {
    const comment: WorkspaceComment = {
      id: randomUUID(),
      proposalId: input.proposalId,
      path: input.path,
      line: input.line,
      author: input.author,
      text: input.text,
      createdAt: this.now(),
    };
    const file = this.read();
    file.comments.push(comment);
    this.write(file);
    return structuredClone(comment);
  }

  list(proposalId: string): WorkspaceComment[] {
    return this.read().comments
      .filter((comment) => comment.proposalId === proposalId)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((comment) => structuredClone(comment));
  }
}
