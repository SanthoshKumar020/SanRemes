import type { CompanyRecord } from "../../../shared/company";
import type { TurnLive } from "@/state/turn-status";
import { useTurnLive } from "@/state/turn-status";
import { turnNowPhrases } from "@/lib/live-activity";
import { memberLiveStatus, type MeetingGroup, type MeetingMember } from "@/lib/team-meeting";
import { useStore } from "@/state/store";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";

export type WorkspaceBotState = "working" | "waiting" | "idle";

export interface WorkspaceBotStatus {
  botId: string;
  name: string;
  role: string;
  state: WorkspaceBotState;
  action?: string;
}

const STATE_KEY: Record<WorkspaceBotState, "workspace.statusWorking" | "workspace.statusWaiting" | "workspace.statusIdle"> = {
  working: "workspace.statusWorking",
  waiting: "workspace.statusWaiting",
  idle: "workspace.statusIdle",
};

const DOT: Record<WorkspaceBotState, string> = {
  working: "bg-success animate-pulse motion-reduce:animate-none",
  waiting: "bg-warning",
  idle: "bg-ink/[0.3]",
};

/** One bot's status-bar row from the room's live turn and the bot's own
 * activity: a live turn makes its speaker working with its current action,
 * a bot waiting on the person stays waiting, everything else is idle. */
export function resolveWorkspaceBotStatuses({ live, action, speakerId, members, group }: {
  live: TurnLive;
  action?: string;
  speakerId?: string | null;
  members: Array<{ role: string; bot: MeetingMember }>;
  group?: MeetingGroup;
}): WorkspaceBotStatus[] {
  const liveWorking = !live.ended && live.status !== null;
  return members.map(({ role, bot }) => {
    const base = group ? memberLiveStatus(bot, group) : bot.activity === "waiting-on-you" ? "waiting" : bot.activity === "working" || bot.busy ? "working" : "idle";
    if (base === "waiting") return { botId: bot.id, name: bot.name, role, state: "waiting" };
    const speaking = liveWorking && (speakerId === bot.id || (speakerId === null && base === "working"));
    if (speaking || base === "working") {
      return { botId: bot.id, name: bot.name, role, state: "working", ...(speaking && action ? { action } : {}) };
    }
    return { botId: bot.id, name: bot.name, role, state: "idle" };
  });
}

/** The workspace's status bar: every role bot with its live state, idle
 * shown outright instead of vanishing, and the room's pending approvals as
 * their own waiting segment. Driven by the same turn state the chats show. */
export function WorkspaceStatusBar({ company, pendingApprovals }: { company: CompanyRecord; pendingApprovals: number }) {
  const { state } = useStore();
  const group = company.groupId ? state.groups.find((candidate) => candidate.id === company.groupId) : undefined;
  const live = useTurnLive(group?.threadId ?? null);
  const activity = turnNowPhrases(live.status, group?.messages.at(-1));
  const members = company.bots
    .map((entry) => ({ role: entry.role, bot: state.bots.find((candidate) => candidate.id === entry.botId) }))
    .filter((entry): entry is { role: string; bot: MeetingMember } => Boolean(entry.bot));
  const statuses = resolveWorkspaceBotStatuses({
    live,
    action: activity?.phrases[0],
    speakerId: group?.busyBotId ?? null,
    members,
    ...(group ? { group } : {}),
  });
  return (
    <div data-testid="workspace-status-bar" role="status" aria-label={t("workspace.statusBar")}
      className="flex h-8 shrink-0 items-center gap-3 overflow-x-auto border-t border-edge bg-panel px-3">
      {statuses.length === 0 && (
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT.idle)} />
          <span className="truncate text-[12px] leading-4 text-ink-secondary">{t("workspace.statusNoBots")}</span>
        </span>
      )}
      {statuses.map((status) => {
        const label = [status.name, t(STATE_KEY[status.state]), status.action].filter(Boolean).join(" · ");
        return (
          <span key={status.botId} className="flex min-w-0 items-center gap-1.5" title={label}>
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[status.state])} />
            <span className="truncate text-[12px] leading-4 text-ink-secondary">
              <span className="font-medium text-ink">{status.name}</span>
              {" · "}{t(STATE_KEY[status.state])}
              {status.action && <>{" · "}<span className="truncate">{status.action}</span></>}
            </span>
          </span>
        );
      })}
      {pendingApprovals > 0 && (
        <span className="flex min-w-0 items-center gap-1.5" title={t("workspace.statusWaitingCount", { count: pendingApprovals })}>
          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT.waiting)} />
          <span className="truncate text-[12px] leading-4 text-ink-secondary">{t("workspace.statusWaitingCount", { count: pendingApprovals })}</span>
        </span>
      )}
    </div>
  );
}
