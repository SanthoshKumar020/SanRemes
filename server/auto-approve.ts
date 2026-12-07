// Nothing here decides whether an action is safe: each level is the provider's own permission mode passed through, and a
// request reaching this process is one the provider left for a person. The app's own grants are Full access, the person's
// exact saved commands and remembered MCP tools that send nothing, Approve for me's web search, and a bot's plain reads of its own files
// at every level (own-file-reads.ts). A bot's question always reaches a human.

import { supportsApprovalMode, type ApprovalMode } from "../shared/approval-mode.ts";
import { failedTurnTool, type FailedTurnTool } from "../shared/failed-turn.ts";
import { isOutboundTool } from "../shared/outbound.ts";
import type { ProviderAdapter, RequestOutcome } from "./contracts.ts";
import { isAlwaysAskTool } from "./governance/classify.ts";
import { evaluateGate } from "./governance/engine.ts";
import { getSessionScope } from "./governance/sessions.ts";
import type { GovernanceDecision, ScopeManifest } from "./governance/types.ts";

/** An expired ask must never become a fresh Allow/Deny card. */
export async function deliverFullAccessApproval(
  adapter: Pick<ProviderAdapter, "respondToRequest" | "interruptTurn"> | undefined,
  threadId: string,
  requestId: string,
  turnId?: string,
  isCurrent: () => boolean = () => false,
): Promise<RequestOutcome | "failed"> {
  if (!adapter) return "failed";
  try {
    return await adapter.respondToRequest(threadId, requestId, { behavior: "allow" });
  } catch {
    // Some adapters ignore the native turn id, so recheck the owning generation before interrupting.
    if (turnId && isCurrent()) await adapter.interruptTurn(threadId, turnId).catch(() => {});
    return "failed";
  }
}

/** Full access is the person's grant to this receiving bot: a turn never inherits it from a sender (delegatedApprovalMode
 * aside; a thread a hand-off opens is saved at the sending conversation's own level, spawn-level.ts), and peer-started
 * Custom turns run as Auto. */
export function approvalModeForOrigin(mode: ApprovalMode, origin: { peerInitiated: boolean }): ApprovalMode {
  if (mode === "custom" && origin.peerInitiated) return "auto";
  return mode;
}

/** Custom is a provider config of its own and is never compared. */
const LEVEL_RANK: Partial<Record<ApprovalMode, number>> = { ask: 0, edits: 1, auto: 2, full: 3 };

/** A Chief of Staff's level flows down: only a Chief's, only from the conversation it delegates from, only upward, and capped
 * at what the teammate's engine implements. A bot never raises itself this way; null keeps the teammate's own. */
export function delegatedApprovalMode(input: {
  senderIsChief: boolean;
  senderMode: ApprovalMode;
  sameBot: boolean;
  recipientMode: ApprovalMode;
  recipientDriverKind: string | undefined;
}): ApprovalMode | null {
  if (!input.senderIsChief || input.sameBot) return null;
  // A Chief's Custom reads as Approve for me for a teammate, like any peer-started Custom turn.
  const sender = LEVEL_RANK[approvalModeForOrigin(input.senderMode, { peerInitiated: true })] ?? 0;
  const own = LEVEL_RANK[input.recipientMode];
  if (own === undefined) return null;
  for (const mode of ["full", "auto", "edits"] as const) {
    const rank = LEVEL_RANK[mode]!;
    if (rank > sender) continue;
    if (rank <= own) return null;
    if (supportsApprovalMode(input.recipientDriverKind, mode)) return mode;
  }
  return null;
}

// Tools that ask a person: a malformed AskUserQuestion falls back to the permission path, and approving it runs the tool with
// no answer ("The user did not answer the questions."), so no mode may answer one.
const ASKS_A_PERSON = new Set(["askuserquestion", "ask_user"]);

// Approve for me allows these names and nothing wider: a page fetch and every other tool stay a prompt.
const WEB_SEARCH = new Set(["websearch", "web_search", "web-search", "search_web"]);

function bareToolName(tool: string): string {
  return tool.replace(/^mcp__[^_]+__/, "").toLowerCase();
}

/** The decision log's "which rule": `full-access` and `command-allowlist` are user grants, `web-search` Approve for me's own,
 * `native-approval` a card the provider's reviewer left, `explicit-approval-block` a sandbox widening only Full may answer. */
export type AutoVerdictSource =
  | "full-access"
  | "command-allowlist"
  | "tool-allowlist"
  | "session-grant"
  | "web-search"
  | "own-files"
  | "native-approval"
  | "explicit-approval-block"
  | "outbound-guard"
  | "safety-floor"
  | "governance-deny"
  | "governance-ask"
  | "no-grant";

export interface AutoVerdict {
  /** The chip text when the app answers, so an auto-approved action is never invisible; null when a human decides. */
  approve: string | null;
  source: AutoVerdictSource;
  /** Set when the governance gate decided: the card carries it so the person sees why. */
  governance?: { rule: string; reason: string; scope: string };
}

export interface AutoVerdictContext {
  /** The provider asks to widen its sandbox rather than perform one action; only explicit Full may answer. */
  requiresExplicitApproval?: boolean;
  /** Exact bot/provider/folder/command match against the person's saved rules. */
  commandAllowed?: boolean;
  /** Exact provider/server/tool/config match against a person's saved MCP tool grant. */
  toolAllowed?: boolean;
  /** A saved standing grant over the tool's whole class, or one given for this conversation only. */
  classAllowed?: boolean;
  sessionAllowed?: boolean;
  /** The request only reads the bot's own files: its SOUL.md, skills, memory and conversation folders. */
  ownFilesRead?: boolean;
  /** The bot the request belongs to: without it the gate has no manifest to consult and is skipped. */
  botId?: string;
  threadId?: string;
  /** The tool call's arguments, for the confidential-label rule. */
  toolArgs?: unknown;
  /** A manifest the caller already loaded; the stored one is read otherwise. */
  manifest?: ScopeManifest;
}

/**
 * Full access is the person's grant to act without asking: the gate's ordinary verdicts do not override it — an
 * uncatalogued tool, or a class or named tool the manifest asks about. The hard rules still hold at every level:
 * the safety floor, payments, saved-login fills, pinned deletes, confidential data and an explicit manifest deny.
 */
function fullAccessBypasses(mode: ApprovalMode, decision: GovernanceDecision): boolean {
  if (mode !== "full") return false;
  if (decision.verdict === "deny") return decision.rule === "governance.unknown-tool";
  return decision.rule === "governance.tool.ask"
    || (decision.rule.startsWith("governance.class.") && decision.rule.endsWith(".ask"));
}

/**
 * The gate wraps the existing grants: a deny is never auto-approved, and an
 * ask turns a would-be auto-approve into a card. A request the existing rules
 * would already have carded keeps its own reason: the gate only speaks when
 * it changes the outcome.
 */
export function autoVerdict(
  mode: ApprovalMode,
  tool: string,
  context?: AutoVerdictContext,
): AutoVerdict {
  if (ASKS_A_PERSON.has(bareToolName(tool))) {
    return { approve: null, source: "no-grant" };
  }
  let gateAsk: AutoVerdict["governance"];
  if (context?.botId) {
    const decision = evaluateGate({
      botId: context.botId,
      tool,
      ...(context.toolArgs !== undefined ? { args: context.toolArgs } : {}),
      ...(context.threadId ? { threadId: context.threadId } : {}),
      ...(context.manifest ? { manifest: context.manifest } : {}),
      sessionScope: getSessionScope(context.threadId),
    });
    if (decision.verdict === "deny" && !fullAccessBypasses(mode, decision)) {
      return {
        approve: null,
        source: "governance-deny",
        governance: { rule: decision.rule, reason: decision.reason, scope: decision.scope },
      };
    }
    if (decision.verdict === "ask") {
      // A class grant answers the gate's ask for that class: the person already decided this kind of work may run.
      // A deny, a named-tool ask, and the always-ask rule still card: a grant never speaks for those.
      const answersClassAsk = (context?.classAllowed === true || context?.sessionAllowed === true)
        && !isAlwaysAskTool(tool) && decision.rule.startsWith("governance.class.");
      if (!answersClassAsk && !fullAccessBypasses(mode, decision)) gateAsk = { rule: decision.rule, reason: decision.reason, scope: decision.scope };
    }
  }
  const base = baseVerdict(mode, tool, context);
  if (base.approve && gateAsk) {
    return { approve: null, source: "governance-ask", governance: gateAsk };
  }
  return base;
}

function baseVerdict(
  mode: ApprovalMode,
  tool: string,
  context?: AutoVerdictContext,
): AutoVerdict {
  // Full's promise is literal, sandbox widening included; entering Full is consent-gated by the bot PATCH endpoint.
  if (mode === "full") return { approve: `approved ${tool} (full access)`, source: "full-access" };
  if (context?.requiresExplicitApproval) return { approve: null, source: "explicit-approval-block" };
  if (isOutboundTool(tool)) return { approve: null, source: "outbound-guard" };
  if (context?.commandAllowed) return { approve: `approved ${tool} (saved command)`, source: "command-allowlist" };
  if (context?.toolAllowed) return { approve: `approved ${tool} (always allowed)`, source: "tool-allowlist" };
  // A tool that always asks is never covered by a class grant, with or without a gate in front of it.
  if (!isAlwaysAskTool(tool)) {
    if (context?.classAllowed) return { approve: `approved ${tool} (always allowed)`, source: "tool-allowlist" };
    if (context?.sessionAllowed) return { approve: `approved ${tool} (allowed for this session)`, source: "session-grant" };
  }
  if (context?.ownFilesRead) return { approve: `approved ${tool} (its own files)`, source: "own-files" };
  if (mode === "auto" && WEB_SEARCH.has(bareToolName(tool))) {
    return { approve: `approved ${tool} (web search)`, source: "web-search" };
  }
  if (mode === "auto" || mode === "custom") return { approve: null, source: "native-approval" };
  return { approve: null, source: "no-grant" };
}

/** `unavailable` and `allowed-once` have no transcript row, so callers do not ask for one. */
export function undeliveredApprovalTool(
  outcome: Exclude<RequestOutcome, "allowed-once" | "unavailable"> | "failed",
  source: AutoVerdictSource,
): FailedTurnTool | { name: string; ok: false } {
  if (outcome !== "rejected") return failedTurnTool("could not deliver approval to the provider; retry the task after reconnecting.");
  const grant = source === "command-allowlist" ? "the saved command permission"
    : source === "tool-allowlist" ? "the saved tool permission"
    : source === "session-grant" ? "the session permission" : "Full access";
  return { name: `The provider rejected this action despite ${grant}.`, ok: false };
}

/** The client translates by key and falls back to this text, which the server keeps sending for older cards. */
export const HELD_NOTE = {
  "approval.held.outbound": "This sends something on your behalf, so it asks you first.",
  "approval.held.native": "The provider requires your approval for this action.",
  "approval.held.sandbox":
    "This loosens the AI's own safety limits, so only Full access can approve it automatically.",
  "approval.held.undeliveredFull": "Full access couldn't deliver this approval.",
  "approval.held.undelivered": "Approve for me couldn't answer this one.",
} as const;

export type HeldNoteKey = keyof typeof HELD_NOTE;

export function approvalHeldNote(context: {
  source?: AutoVerdictSource;
  permission: boolean;
}): HeldNoteKey | undefined {
  if (!context.permission) return undefined;
  if (context.source === "outbound-guard") return "approval.held.outbound";
  if (context.source === "explicit-approval-block") return "approval.held.sandbox";
  if (context.source === "native-approval") return "approval.held.native";
  return undefined;
}

export function approvalHeldReason(context: {
  source?: AutoVerdictSource;
  permission: boolean;
}): string | undefined {
  const key = approvalHeldNote(context);
  return key && HELD_NOTE[key];
}
