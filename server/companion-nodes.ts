// Companion nodes: paired phones that opted in as agent nodes. The desktop
// asks a node for a device-local action; the phone collects only actions the
// owner approved on the desktop, runs them, and posts the result back.
// Nothing here runs anything on a phone: this is the record the HTTP routes
// read and write.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

import type { CompanionNode, CompanionNodeAction, CompanionNodeActionResult, CompanionNodeReport } from "../packages/phone-protocol/src/companion-node.ts";
import { COMPANION_NODE_ACTION_KINDS, COMPANION_NODE_APPROVAL_TTL_MS, COMPANION_NODE_DISPATCH_TTL_MS, COMPANION_NODE_MAX_AWAITING, isCompanionNodeActionKind } from "../packages/phone-protocol/src/companion-node.ts";
import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

const SAVE_AFTER_MS = 1_000;
const DEVICE_ID = /^[\w-]{1,128}$/u;
const LABEL = /^.{1,80}$/su;

const reportSchema = z.object({
  batteryLevel: z.number().min(0).max(1).optional(),
  charging: z.boolean().optional(),
  online: z.boolean(),
  appVersion: z.string().min(1).max(80).optional(),
  reportedAt: z.number().finite().nonnegative(),
});
const nodeSchema = z.object({
  id: z.string().regex(DEVICE_ID),
  label: z.string().regex(LABEL),
  registeredAt: z.number().finite().nonnegative(),
  enabled: z.boolean(),
  lastSeenAt: z.number().finite().nonnegative().nullable(),
  lastReport: reportSchema.nullable(),
});
const actionSchema = z.object({
  id: z.string().min(1),
  nodeId: z.string().regex(DEVICE_ID),
  kind: z.enum(COMPANION_NODE_ACTION_KINDS),
  status: z.enum(["awaiting-approval", "approved", "denied", "dispatched", "done", "failed", "expired"]),
  detail: z.string().min(1).max(200).optional(),
  requestedAt: z.number().finite().nonnegative(),
  requestedBy: z.literal("owner"),
  decidedAt: z.number().finite().nonnegative().optional(),
  dispatchedAt: z.number().finite().nonnegative().optional(),
  completedAt: z.number().finite().nonnegative().optional(),
  result: z.object({
    ok: z.boolean(),
    detail: z.string().min(1).max(500).optional(),
    report: reportSchema.optional(),
  }).optional(),
});
const fileSchema = z.object({
  version: z.literal(1),
  nodes: z.array(nodeSchema).optional(),
  actions: z.array(actionSchema).optional(),
});

export interface CompanionNodesOptions {
  file?: string;
  dataDir?: string;
  now?: () => number;
}

export type CompanionNodeActionRequestOutcome =
  | { action: CompanionNodeAction }
  | { error: "unknown-node" | "node-off" | "too-many-awaiting" | "bad-kind" | "bad-detail" };

function cleanReport(report: unknown, now: number): CompanionNodeReport | null {
  const parsed = reportSchema.safeParse(report);
  if (!parsed.success) return null;
  return { ...parsed.data, reportedAt: parsed.data.reportedAt || now };
}

function cleanResult(result: unknown, now: number): CompanionNodeActionResult | null {
  if (typeof result !== "object" || result === null || Array.isArray(result)) return null;
  const input = result as Record<string, unknown>;
  if (typeof input.ok !== "boolean") return null;
  const out: CompanionNodeActionResult = { ok: input.ok };
  if (typeof input.detail === "string" && input.detail.trim()) out.detail = input.detail.trim().slice(0, 500);
  const report = cleanReport(input.report, now);
  if (report) out.report = report;
  return out;
}

export class CompanionNodes {
  private readonly file: string;
  private readonly now: () => number;
  private nodes: CompanionNode[] = [];
  private actions: CompanionNodeAction[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Saves are refused while set, so an empty state never overwrites an unreadable file. */
  private unreadable = false;

  constructor(options: CompanionNodesOptions = {}) {
    this.file = options.file ?? join(options.dataDir ?? DATA_DIR, "companion-nodes.json");
    this.now = options.now ?? Date.now;
    try {
      const parsed = fileSchema.safeParse(JSON.parse(readFileSync(this.file, "utf8")));
      if (!parsed.success) throw parsed.error;
      this.nodes = parsed.data.nodes ?? [];
      this.actions = parsed.data.actions ?? [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        this.unreadable = true;
        console.error(`companion nodes: ignoring unreadable ${this.file}: ${error instanceof SyntaxError ? "invalid JSON" : error instanceof Error ? error.message : "unable to read"}`);
      }
    }
  }

  listNodes(): CompanionNode[] {
    this.pruneExpired();
    return this.nodes.map((node) => ({
      ...node,
      lastReport: node.lastReport ? { ...node.lastReport } : null,
      awaitingApproval: this.actions.filter((action) => action.nodeId === node.id && action.status === "awaiting-approval").length,
    }));
  }

  node(id: string): CompanionNode | null {
    const found = this.nodes.find((entry) => entry.id === id);
    if (!found) return null;
    return { ...found, lastReport: found.lastReport ? { ...found.lastReport } : null };
  }

  /** A paired phone opts in as a node; re-registering refreshes its label and turns it back on. */
  register(id: string, label: string): CompanionNode | null {
    this.assertWritable();
    if (!DEVICE_ID.test(id) || !LABEL.test(label.trim())) return null;
    const at = this.nodes.findIndex((entry) => entry.id === id);
    if (at === -1) {
      const node: CompanionNode = { id, label: label.trim(), registeredAt: this.now(), enabled: true, lastSeenAt: null, lastReport: null };
      this.nodes.push(node);
      this.save();
      return { ...node };
    }
    const existing = this.nodes[at]!;
    existing.label = label.trim();
    existing.enabled = true;
    this.save();
    return { ...existing, lastReport: existing.lastReport ? { ...existing.lastReport } : null };
  }

  unregister(id: string): boolean {
    this.assertWritable();
    const at = this.nodes.findIndex((entry) => entry.id === id);
    if (at === -1) return false;
    this.nodes.splice(at, 1);
    this.actions = this.actions.filter((action) => action.nodeId !== id);
    this.save();
    return true;
  }

  setEnabled(id: string, on: boolean): CompanionNode | null {
    this.assertWritable();
    const found = this.nodes.find((entry) => entry.id === id);
    if (!found) return null;
    found.enabled = on;
    this.save();
    return { ...found, lastReport: found.lastReport ? { ...found.lastReport } : null };
  }

  /** A node's check-in: its last-seen time moves, and a report replaces the previous one. */
  touch(id: string, report?: unknown): CompanionNode | null {
    this.assertWritable();
    const found = this.nodes.find((entry) => entry.id === id);
    if (!found) return null;
    found.lastSeenAt = this.now();
    const clean = report === undefined ? null : cleanReport(report, this.now());
    if (clean) found.lastReport = clean;
    this.save();
    return { ...found, lastReport: found.lastReport ? { ...found.lastReport } : null };
  }

  /** Ask a node for an action. It waits for the owner's approval: nothing is
   * dispatched from here. Null outcomes name the refusal. */
  requestAction(nodeId: string, kind: unknown, detail?: unknown): CompanionNodeActionRequestOutcome {
    this.assertWritable();
    this.pruneExpired();
    if (!isCompanionNodeActionKind(kind)) return { error: "bad-kind" };
    const node = this.nodes.find((entry) => entry.id === nodeId);
    if (!node) return { error: "unknown-node" };
    if (!node.enabled) return { error: "node-off" };
    const text = typeof detail === "string" ? detail.trim() : "";
    if (kind === "notify" && !text) return { error: "bad-detail" };
    if (this.actions.filter((action) => action.nodeId === nodeId && action.status === "awaiting-approval").length >= COMPANION_NODE_MAX_AWAITING) {
      return { error: "too-many-awaiting" };
    }
    const action: CompanionNodeAction = {
      id: randomUUID(),
      nodeId,
      kind,
      status: "awaiting-approval",
      ...(kind === "notify" ? { detail: text.slice(0, 200) } : {}),
      requestedAt: this.now(),
      requestedBy: "owner",
    };
    this.actions.push(action);
    this.save();
    return { action: { ...action } };
  }

  listActions(nodeId: string): CompanionNodeAction[] {
    this.pruneExpired();
    return this.actions.filter((action) => action.nodeId === nodeId).map((action) => ({ ...action, result: action.result ? { ...action.result } : undefined }));
  }

  action(actionId: string): CompanionNodeAction | null {
    const found = this.actions.find((action) => action.id === actionId);
    return found ? { ...found, result: found.result ? { ...found.result } : undefined } : null;
  }

  approve(actionId: string): CompanionNodeAction | null {
    return this.decide(actionId, "approved");
  }

  deny(actionId: string): CompanionNodeAction | null {
    return this.decide(actionId, "denied");
  }

  private decide(actionId: string, status: "approved" | "denied"): CompanionNodeAction | null {
    this.assertWritable();
    this.pruneExpired();
    const found = this.actions.find((action) => action.id === actionId);
    if (!found || found.status !== "awaiting-approval") return null;
    found.status = status;
    found.decidedAt = this.now();
    this.save();
    return { ...found };
  }

  /** The phone collects its approved actions; collecting marks them dispatched, so a second poll does not run one twice. */
  takeApproved(nodeId: string): CompanionNodeAction[] {
    this.assertWritable();
    this.pruneExpired();
    const node = this.nodes.find((entry) => entry.id === nodeId);
    if (!node || !node.enabled) return [];
    const taken = this.actions.filter((action) => action.nodeId === nodeId && action.status === "approved");
    for (const action of taken) {
      action.status = "dispatched";
      action.dispatchedAt = this.now();
    }
    if (taken.length) {
      node.lastSeenAt = this.now();
      this.save();
    }
    return taken.map((action) => ({ ...action }));
  }

  /** The phone answers an action it collected. Only a dispatched action can be completed. */
  complete(actionId: string, result: unknown): CompanionNodeAction | null {
    this.assertWritable();
    const found = this.actions.find((action) => action.id === actionId);
    if (!found || found.status !== "dispatched") return null;
    const clean = cleanResult(result, this.now());
    if (!clean) return null;
    found.status = clean.ok ? "done" : "failed";
    found.completedAt = this.now();
    found.result = clean;
    const node = this.nodes.find((entry) => entry.id === found.nodeId);
    if (node) {
      node.lastSeenAt = this.now();
      if (clean.report) node.lastReport = clean.report;
    }
    this.save();
    return { ...found, result: { ...found.result } };
  }

  flush(): void {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.save();
  }

  private pruneExpired(): void {
    const now = this.now();
    let changed = false;
    for (const action of this.actions) {
      if (action.status === "awaiting-approval" && now - action.requestedAt > COMPANION_NODE_APPROVAL_TTL_MS) {
        action.status = "expired";
        changed = true;
      } else if (action.status === "approved" && action.decidedAt !== undefined && now - action.decidedAt > COMPANION_NODE_DISPATCH_TTL_MS) {
        action.status = "expired";
        changed = true;
      }
    }
    if (changed) this.saveSoon();
  }

  private assertWritable(): void {
    if (this.unreadable) throw Object.assign(new Error("The saved companion nodes could not be read. Repair companion-nodes.json before changing them."), { status: 503 });
  }

  private saveSoon(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.save(); }, SAVE_AFTER_MS);
    this.saveTimer.unref?.();
  }

  private save(): void {
    if (this.unreadable) return;
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileAtomic(this.file, JSON.stringify({ version: 1, nodes: this.nodes, actions: this.actions }, null, 2), { mode: 0o600 });
  }
}
