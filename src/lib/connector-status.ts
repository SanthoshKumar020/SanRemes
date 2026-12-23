import { t } from "@/lib/i18n";

export interface ConnectorStatus {
  connected: boolean;
  pending?: boolean;
  status?: string;
  accounts?: ConnectorAccount[];
}

export interface ConnectorAccount {
  id: string;
  alias?: string;
  status: string;
}

export type ConnectorInventoryPhase = "loading" | "ready" | "error";

const ACTIVE = /^active$/i;
const UNFINISHED = /^(initiated|initializing|pending)$/i;

/** An app counts as connected only through an ACTIVE account; with no account list (an app that needs no sign-in, or
 *  only the Session's answer) the server's flag stands. */
export function hasActiveConnection(state: ConnectorStatus | undefined): boolean {
  const accounts = state?.accounts ?? [];
  return accounts.length ? accounts.some((account) => ACTIVE.test(account.status)) : state?.connected === true;
}

export function needsReconnect(account: ConnectorAccount): boolean {
  return !ACTIVE.test(account.status) && !UNFINISHED.test(account.status);
}

/** The newest account that stopped working, when the app has no working one left. */
export function accountToReconnect(state: ConnectorStatus | undefined): ConnectorAccount | undefined {
  return hasActiveConnection(state) ? undefined : state?.accounts?.find(needsReconnect);
}

export function requiresAccountAlias(message: string) {
  return /account alias.*existing connection.*not replaced/i.test(message);
}

export function accountAliasTaken(message: string) {
  return /account alias .* is already in use/i.test(message);
}

export function connectorActionLabel(
  phase: ConnectorInventoryPhase,
  state: { busy: boolean; included: boolean; canContinue: boolean; pending?: boolean; reconnect?: boolean; hasAccounts: boolean; failed: boolean },
) {
  if (state.busy) return null;
  if (state.included) return t("connectors.action.included");
  if (phase === "loading") return t("connectors.action.checking");
  if (phase === "error") return t("connectors.action.unavailable");
  if (state.canContinue) return t("connectors.action.continue");
  if (state.pending) return t("connectors.action.checkStatus");
  if (state.reconnect) return t("connectors.action.reconnect");
  if (state.hasAccounts) return t("connectors.action.addAccount");
  if (state.failed) return t("connectors.action.retry");
  return t("connectors.action.connect");
}

export type ConnectorStandingState = "ready" | "connecting" | "connected" | "needs-attention" | "unavailable";

export interface ConnectorStanding {
  state: ConnectorStandingState;
  /** The exact reason behind needs-attention / unavailable, when one is known. */
  reason?: string;
}

const STANDING_LABELS = {
  ready: "connectors.state.ready",
  connecting: "connectors.state.connecting",
  connected: "connectors.state.connected",
  "needs-attention": "connectors.state.needsAttention",
  unavailable: "connectors.state.unavailable",
} as const;

export function connectorStandingLabel(state: ConnectorStandingState): string {
  return t(STANDING_LABELS[state]);
}

/** One plain standing for a connection card, mapped from the inventory phase, the account list and any
 *  reason the card already knows. A working account outranks a stale inventory read; a known reason
 *  outranks the generic label. */
export function connectorStanding(input: {
  phase?: ConnectorInventoryPhase;
  configured?: boolean;
  unavailableReason?: string | null;
  busy?: boolean;
  included?: boolean;
  status?: ConnectorStatus;
}): ConnectorStanding {
  if (input.unavailableReason) return { state: "unavailable", reason: input.unavailableReason };
  const failed = Boolean(input.status?.status && /^(expired|failed)$/i.test(input.status.status));
  if (input.busy || (input.status?.pending && !failed)) {
    return { state: "connecting", reason: input.status?.pending ? t("connectors.finishSetup") : undefined };
  }
  if (!hasActiveConnection(input.status) && accountToReconnect(input.status)) {
    return { state: "needs-attention", reason: t("connectors.signedOut") };
  }
  if (failed && !(input.status?.accounts?.length)) {
    return { state: "needs-attention", reason: t("connectors.authExpired") };
  }
  if (input.included || hasActiveConnection(input.status)) return { state: "connected" };
  if (input.phase === "error") return { state: "needs-attention", reason: t("connectors.empty.errorDesc") };
  if (input.configured === false) return { state: "unavailable", reason: t("connectors.notConfigured") };
  if (input.phase === "loading") return { state: "connecting", reason: t("connectors.action.checking") };
  return { state: "ready" };
}

/** How long a connect flow watches the inventory after the sign-in page
 * opens, and how many failed reads in a row mean the check itself is down.
 * Either way the flow ends in needs-attention with a retry, never in a
 * silent wait. */
export const CONNECT_POLL_MS = 4_000;
export const CONNECT_POLL_TRIES = 30;
export const CONNECT_POLL_MAX_FAILURES = 3;

export type ConnectPollVerdict = "connected" | "waiting" | "timed-out" | "unreachable";

export function connectPollVerdict(input: { connected: boolean; tries: number; failures: number }): ConnectPollVerdict {
  if (input.connected) return "connected";
  if (input.failures >= CONNECT_POLL_MAX_FAILURES) return "unreachable";
  if (input.tries >= CONNECT_POLL_TRIES) return "timed-out";
  return "waiting";
}

/** Slugs that flipped to connected since the previous inventory read. A slug
 * the previous read never saw does not count, so the first read of a session
 * never announces connections that were already there. */
export function newlyConnectedSlugs(
  previous: Readonly<Record<string, boolean>>,
  next: Readonly<Record<string, boolean>>,
): string[] {
  return Object.keys(next).filter((slug) => previous[slug] === false && next[slug] === true);
}

export interface InventoryReadState {
  /** Sequence of the newest read applied so far; reads are numbered when
   * they start, so a slow older read finishing late is recognizable. */
  seq: number;
  connected: Record<string, boolean>;
}

/** Fold one inventory read into the state a connect flow shows. A read that
 * started before the newest applied read is stale: it changes nothing and
 * announces nothing, so overlapping polls, focus checks and manual refreshes
 * cannot flip a connected row back or announce the same connection twice.
 * Every slug that flipped in the applied read is returned, so several tools
 * connecting between two reads are all announced, not just the first. */
export function mergeInventoryRead(
  state: InventoryReadState,
  seq: number,
  next: Readonly<Record<string, boolean>>,
): { state: InventoryReadState; flipped: string[]; applied: boolean } {
  if (seq <= state.seq) return { state, flipped: [], applied: false };
  return {
    state: { seq, connected: { ...next } },
    flipped: newlyConnectedSlugs(state.connected, next),
    applied: true,
  };
}

/** The "connected just now" line for one tool, or for several that flipped
 * in the same inventory read. */
export function justConnectedMessage(labels: readonly string[]): string {
  if (labels.length === 1) return t("company.connectedJustNow", { app: labels[0]! });
  return t("company.connectedJustNowMany", { apps: labels.join(", ") });
}

export function connectedInventoryCopy(phase: ConnectorInventoryPhase) {
  if (phase === "loading") return {
    title: t("connectors.empty.loadingTitle"),
    description: t("connectors.empty.loadingDesc"),
  };
  if (phase === "error") return {
    title: t("connectors.empty.errorTitle"),
    description: t("connectors.empty.errorDesc"),
  };
  return {
    title: t("connectors.empty.noneTitle"),
    description: t("connectors.empty.noneDesc"),
  };
}
