/** Companion nodes: a paired phone that opted in as an agent node. The desktop
 * may ask it to perform device-local actions, and the phone's results feed
 * back into the run. Nothing runs on the phone without the owner's explicit
 * approval on the desktop first, and the phone only ever acts while it is a
 * registered node. A node's id is the paired session id the phone app sends
 * as `x-sanremes-companion-device`, the same id live calls already use. */

/** What the desktop may ask a node to do. `report` and `ping` only read the
 * phone's state; `notify` shows owner-written text on the phone; `vibrate`
 * taps it once. Camera, microphone and anything that opens another app are
 * not node actions. */
export const COMPANION_NODE_ACTION_KINDS = ["report", "ping", "notify", "vibrate"] as const;
export type CompanionNodeActionKind = (typeof COMPANION_NODE_ACTION_KINDS)[number];

export function isCompanionNodeActionKind(value: unknown): value is CompanionNodeActionKind {
  return typeof value === "string" && (COMPANION_NODE_ACTION_KINDS as readonly string[]).includes(value);
}

/** How long a requested action waits for the owner's approval before it lapses. */
export const COMPANION_NODE_APPROVAL_TTL_MS = 10 * 60_000;
/** How long an approved action waits for the phone to collect it before it lapses. */
export const COMPANION_NODE_DISPATCH_TTL_MS = 5 * 60_000;
/** Awaiting-approval actions held per node at once; further requests are refused until one settles. */
export const COMPANION_NODE_MAX_AWAITING = 5;

/** What a node action is doing. `awaiting-approval`: asked, not yet allowed.
 * `approved`: the owner allowed it and the phone may collect it. `dispatched`:
 * the phone collected it and has not answered yet. `done` / `failed`: the
 * phone answered. `denied` / `expired`: it never ran. */
export type CompanionNodeActionStatus =
  | "awaiting-approval"
  | "approved"
  | "denied"
  | "dispatched"
  | "done"
  | "failed"
  | "expired";

/** A node's own report of its state: battery when the phone can read it,
 * whether it is online, and the companion app's version. */
export interface CompanionNodeReport {
  /** 0 to 1 when the phone can read its battery; absent when it cannot. */
  batteryLevel?: number;
  charging?: boolean;
  online: boolean;
  appVersion?: string;
  reportedAt: number;
}

/** One registered node. `lastSeenAt` is the last report or collected action;
 * null until the phone has checked in as a node. `awaitingApproval` is
 * derived at projection, never stored. */
export interface CompanionNode {
  id: string;
  label: string;
  registeredAt: number;
  /** Off means the phone stays paired but takes no node actions. */
  enabled: boolean;
  lastSeenAt: number | null;
  lastReport: CompanionNodeReport | null;
  awaitingApproval?: number;
}

/** What the phone sends back for an action it ran. */
export interface CompanionNodeActionResult {
  ok: boolean;
  detail?: string;
  /** `report` and `ping` answer with a fresh report. */
  report?: CompanionNodeReport;
}

/** One asked-for node action, from request to answer. */
export interface CompanionNodeAction {
  id: string;
  nodeId: string;
  kind: CompanionNodeActionKind;
  status: CompanionNodeActionStatus;
  /** The owner's words for `notify`; absent for the other kinds. */
  detail?: string;
  requestedAt: number;
  requestedBy: "owner";
  decidedAt?: number;
  dispatchedAt?: number;
  completedAt?: number;
  result?: CompanionNodeActionResult;
}

/** POST /api/companion-nodes/:id/actions: what the desktop sends to ask for one. */
export interface CompanionNodeActionRequest {
  kind: CompanionNodeActionKind;
  /** Required for `notify`: the text the phone shows, up to 200 characters. */
  detail?: string;
}
