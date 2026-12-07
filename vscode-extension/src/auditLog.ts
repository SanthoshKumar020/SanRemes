/** The panel's own audit log: every action it takes on its own — an edit it
 * auto-applied, a shell command it auto-ran, a checkpoint it restored — with
 * the permission mode that allowed it and the thread it acted in. Append-only
 * and capped; entries are never edited after the fact. The desktop keeps a
 * fuller log on its side (GET /api/admin-activity on the app port, backed by
 * server/admin-activity.ts), but that route is not on the Bot API door, so
 * this log is what the panel can show without a server change. */

import type { PermissionMode } from "./permissions";

export type AuditAction = "edit-applied" | "shell-run" | "checkpoint-restored";

export interface AuditEntry {
  id: string;
  at: string;
  action: AuditAction;
  /** The file an edit touched, or the file a checkpoint restored. */
  file?: string;
  /** The shell command that ran. */
  command?: string;
  permissionMode: PermissionMode;
  threadId?: string;
  botId?: string;
  detail?: string;
}

export interface AuditMementoShape {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}

export const AUDIT_LOG_KEY = "sanremes.auditLog";
export const MAX_AUDIT_ENTRIES = 200;

/** The desktop audit route, for the integration that wires a server read:
 * GET /api/admin-activity?from&to&what&who exists on the app port but has no
 * /hooks/api/... alias, so the Bot API door cannot reach it yet. */
export const SERVER_AUDIT_ROUTE = "/api/admin-activity";

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  "edit-applied": "Edit auto-applied",
  "shell-run": "Shell auto-run",
  "checkpoint-restored": "Checkpoint restored",
};

export function auditActionLabel(action: AuditAction): string {
  return AUDIT_ACTION_LABELS[action];
}

export function createAuditEntry(
  input: Omit<AuditEntry, "id" | "at">,
  now: Date = new Date(),
): AuditEntry {
  const at = now.toISOString();
  return {
    id: `audit-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at,
    ...input,
  };
}

export function isAuditEntry(value: unknown): value is AuditEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as AuditEntry;
  return typeof entry.id === "string" && typeof entry.at === "string" &&
    (entry.action === "edit-applied" || entry.action === "shell-run" || entry.action === "checkpoint-restored") &&
    (entry.permissionMode === "ask" || entry.permissionMode === "always" || entry.permissionMode === "full");
}

/** One row as the Hub view renders it: plain strings, newest first. */
export interface AuditRow {
  at: string;
  action: string;
  target: string;
  mode: string;
  thread: string;
}

export function auditLogRows(entries: readonly AuditEntry[]): AuditRow[] {
  return [...entries]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .map((entry) => ({
      at: entry.at,
      action: auditActionLabel(entry.action),
      target: entry.file ?? entry.command ?? entry.detail ?? "",
      mode: entry.permissionMode,
      thread: entry.threadId ?? "",
    }));
}

export class AuditLog {
  constructor(private readonly store: AuditMementoShape) {}

  list(): AuditEntry[] {
    const raw = this.store.get(AUDIT_LOG_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter(isAuditEntry).sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  async append(entry: AuditEntry): Promise<void> {
    await this.store.update(AUDIT_LOG_KEY, [entry, ...this.list()].slice(0, MAX_AUDIT_ENTRIES));
  }

  listForThread(threadId: string): AuditEntry[] {
    return this.list().filter((entry) => entry.threadId === threadId);
  }

  async clear(): Promise<void> {
    await this.store.update(AUDIT_LOG_KEY, []);
  }
}

/** A rule set a team commits to the workspace so every bot on it works the
 * same way; the panel reads it, it never invents one. The file itself
 * (.sanremes/rules) belongs to the rules worker. */
export interface SharedRuleSet {
  version: number;
  rules: string[];
  updatedAt: string;
  updatedBy?: string;
}

export function isSharedRuleSet(value: unknown): value is SharedRuleSet {
  if (typeof value !== "object" || value === null) return false;
  const set = value as SharedRuleSet;
  return typeof set.version === "number" && Array.isArray(set.rules) &&
    set.rules.every((rule) => typeof rule === "string") && typeof set.updatedAt === "string";
}

/** A checkpoint the whole team can restore from: the file hashes, not the
 * files — restoring still goes through the panel's checkpoint flow. */
export interface SharedCheckpoint {
  id: string;
  threadId: string;
  botId: string;
  label: string;
  at: string;
  files: Array<{ path: string; hash: string }>;
}

export function isSharedCheckpoint(value: unknown): value is SharedCheckpoint {
  if (typeof value !== "object" || value === null) return false;
  const checkpoint = value as SharedCheckpoint;
  return typeof checkpoint.id === "string" && typeof checkpoint.threadId === "string" &&
    typeof checkpoint.botId === "string" && typeof checkpoint.label === "string" &&
    typeof checkpoint.at === "string" && Array.isArray(checkpoint.files) &&
    checkpoint.files.every((file) => typeof file.path === "string" && typeof file.hash === "string");
}

/** A row from the desktop's GET /api/admin-activity, reshaped into a Hub row
 * so the Hub can show server and panel actions in one list. The server's
 * action is shown verbatim — it is not one of this log's three actions, so
 * it is never forced into one. */
export function serverAuditRow(row: unknown): AuditRow | null {
  if (typeof row !== "object" || row === null) return null;
  const candidate = row as { type?: unknown; at?: unknown; action?: unknown; target?: unknown; what?: unknown };
  if (candidate.type !== "admin" || typeof candidate.at !== "string" || typeof candidate.action !== "string") return null;
  const target = candidate.target as { kind?: unknown; id?: unknown; name?: unknown } | undefined;
  return {
    at: candidate.at,
    action: candidate.action,
    target: typeof target?.name === "string" ? target.name : typeof target?.id === "string" ? target.id : typeof target?.kind === "string" ? target.kind : "",
    mode: "server",
    thread: "",
  };
}
