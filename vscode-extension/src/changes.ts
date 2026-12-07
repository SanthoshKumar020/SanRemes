/** Workspace snapshots, change detection and checkpoints. A snapshot records
 * the text of every tracked file before a turn; the diff after the turn is
 * what the bot changed, and the checkpoint is the before-state that an undo
 * restores. Binary and oversize files are tracked by hash only and never
 * restored. */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import * as path from "node:path";

export interface SnapshotFile {
  hash: string;
  /** File text, or null for a binary or oversize file. */
  content: string | null;
}

export type Snapshot = Map<string, SnapshotFile>;

export interface FileChange {
  path: string;
  kind: "added" | "modified" | "deleted";
  /** Contents before the turn, null when the file is new, binary or oversize. */
  before: string | null;
  /** Contents after the turn, null when the file is gone, binary or oversize. */
  after: string | null;
}

export interface CheckpointFile {
  path: string;
  /** The file existed before the turn. False when the turn created it. */
  existed: boolean;
  /** Contents before the turn; null when the file did not exist, or when it
   * is binary or oversize and no before-state was kept. */
  before: string | null;
}

export interface Checkpoint {
  id: string;
  at: number;
  label: string;
  files: CheckpointFile[];
}

const SKIP_DIRS = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  "__pycache__",
  ".venv",
  "venv",
  ".next",
  "out",
  "dist",
  "build",
  "target",
  ".turbo",
  "coverage",
]);

/** Largest single file kept in a snapshot, and the total snapshot budget. */
export const MAX_SNAPSHOT_FILE_BYTES = 256 * 1024;
export const MAX_SNAPSHOT_FILES = 2_000;
export const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;

function hashBuffer(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex").slice(0, 16);
}

function isBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 8000).includes(0);
}

async function walk(root: string, relative: string, out: string[]): Promise<void> {
  const dir = relative === "" ? root : path.join(root, relative);
  let entries: Array<{ name: string; isDirectory: () => boolean; isFile: () => boolean }>;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const child = relative === "" ? entry.name : `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await walk(root, child, out);
    } else if (entry.isFile()) {
      out.push(child);
    }
  }
}

/** Every tracked file under root, as workspace-relative paths. */
export async function listTrackedFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  await walk(root, "", files);
  return files.sort();
}

/** A snapshot of root's tracked files. Files over the size cap, binary
 * files and files that vanish mid-read are recorded by hash only. */
export async function snapshotDir(root: string): Promise<Snapshot> {
  const snapshot: Snapshot = new Map();
  const files = await listTrackedFiles(root);
  let total = 0;
  for (const relative of files.slice(0, MAX_SNAPSHOT_FILES)) {
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(path.join(root, relative));
    } catch {
      continue;
    }
    total += buffer.length;
    if (total > MAX_SNAPSHOT_BYTES) break;
    const hash = hashBuffer(buffer);
    if (buffer.length > MAX_SNAPSHOT_FILE_BYTES || isBinary(buffer)) {
      snapshot.set(relative, { hash, content: null });
    } else {
      snapshot.set(relative, { hash, content: buffer.toString("utf8") });
    }
  }
  return snapshot;
}

/** What changed between two snapshots of the same folder. */
export function diffSnapshots(before: Snapshot, after: Snapshot): FileChange[] {
  const changes: FileChange[] = [];
  const paths = new Set([...before.keys(), ...after.keys()]);
  for (const file of [...paths].sort()) {
    const oldEntry = before.get(file);
    const newEntry = after.get(file);
    if (oldEntry && !newEntry) {
      changes.push({ path: file, kind: "deleted", before: oldEntry.content, after: null });
    } else if (!oldEntry && newEntry) {
      changes.push({ path: file, kind: "added", before: null, after: newEntry.content });
    } else if (oldEntry && newEntry && oldEntry.hash !== newEntry.hash) {
      changes.push({ path: file, kind: "modified", before: oldEntry.content, after: newEntry.content });
    }
  }
  return changes;
}

/** A checkpoint holds the before-state of exactly the files a turn changed. */
export function checkpointFromChanges(id: string, label: string, changes: FileChange[]): Checkpoint {
  return {
    id,
    at: Date.now(),
    label,
    files: changes.map((change) => ({ path: change.path, existed: change.kind !== "added", before: change.before })),
  };
}

function inside(root: string, relative: string): string | null {
  const resolved = path.resolve(root, relative);
  const base = path.resolve(root) + path.sep;
  return resolved.startsWith(base) ? resolved : null;
}

/** Restores a checkpoint: every file returns to its before-state, files the
 * turn created are deleted. Binary or oversize files have no before-state and
 * are skipped, never guessed. */
export async function restoreCheckpoint(
  root: string,
  checkpoint: Checkpoint,
): Promise<{ restored: string[]; skipped: string[] }> {
  const restored: string[] = [];
  const skipped: string[] = [];
  for (const file of checkpoint.files) {
    const target = inside(root, file.path);
    if (target === null) {
      skipped.push(file.path);
      continue;
    }
    if (!file.existed) {
      try {
        await fs.unlink(target);
        restored.push(file.path);
      } catch {
        skipped.push(file.path);
      }
      continue;
    }
    if (file.before === null) {
      skipped.push(file.path);
      continue;
    }
    try {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.before, "utf8");
      restored.push(file.path);
    } catch {
      skipped.push(file.path);
    }
  }
  return { restored, skipped };
}
