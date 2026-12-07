import { approvalModeFor, type ApprovalMode } from "../../shared/approval-mode";
import { effectiveOutboundPolicy } from "../../shared/outbound";
import type { Bot } from "@/state/store";

type SafetyBot = Pick<Bot, "approvalMode" | "autoApprove" | "alwaysAllow" | "composio" | "connectorScopes" | "outbound">;

/** What a bot may do, read off the broker's own state: its approval mode, its outbound rule, and its app grants. */
export interface BotSafetySummary {
  approvalMode: ApprovalMode;
  outboundAsks: boolean;
  apps: { kind: "none" } | { kind: "all" } | { kind: "some"; count: number };
  standingApprovals: number;
}

export function botSafetySummary(bot: SafetyBot): BotSafetySummary {
  const mode = approvalModeFor(bot);
  const outbound = effectiveOutboundPolicy(bot.outbound, mode === "full");
  const apps = bot.connectorScopes?.apps;
  const granted = apps ? Object.keys(apps).length : null;
  return {
    approvalMode: mode,
    outboundAsks: outbound.policy === "ask",
    apps: bot.composio === false || granted === 0 ? { kind: "none" } : granted === null ? { kind: "all" } : { kind: "some", count: granted },
    standingApprovals: bot.alwaysAllow?.length ?? 0,
  };
}

/** A day cap in force, as GET /api/usage/caps reports it. */
export interface DayCapState {
  scope: string;
  botId?: string;
  period: string;
  unit: "usd" | "tokens";
  limit: number;
  used: number;
  percent: number;
  warn: boolean;
  reached: boolean;
  resetsAt: number;
}

/** A bot's day caps, dollars first: the dashboard shows what today may still spend. */
export function botDayCaps(botId: string, caps: readonly DayCapState[] | null | undefined): DayCapState[] {
  if (!caps) return [];
  return caps
    .filter((cap) => cap.scope === "bot" && cap.botId === botId && cap.period === "day")
    .sort((a, b) => (a.unit === b.unit ? 0 : a.unit === "usd" ? -1 : 1));
}

/** Saved command rules for a bot, or null when the counts call was refused: unknown, not zero. */
export function allowlistCount(counts: Record<string, number> | null | undefined, botId: string): number | null {
  if (!counts) return null;
  return counts[botId] ?? 0;
}
