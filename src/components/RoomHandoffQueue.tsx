import { handoffQueue } from "@/lib/room-handoff";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { Bot, Message } from "@/state/store";
import { BotAvatar } from "./Avatar";

/** The room's handoffs, in the order they were sent: who each one waits on, and who picked theirs up. */
export function RoomHandoffQueue({ messages, members }: { messages: readonly Message[]; members: readonly Bot[] }) {
  const queue = handoffQueue(messages, members);
  if (!queue.length) return null;
  return (
    <ul data-testid="room-handoff-queue" className="flex flex-col gap-0.5 pl-12 text-[13px] text-ink-secondary">
      {queue.map((entry) => {
        const bot = members.find((member) => member.id === entry.toBotId);
        return (
          <li key={entry.id} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full",
              entry.state === "accepted" ? "bg-success" : "animate-pulse bg-warning")} />
            {bot && <BotAvatar bot={bot} state="happy" size={16} animated={false} />}
            <span dir="auto" className="min-w-0 truncate">
              {t(entry.state === "accepted" ? "room.handoff.accepted" : "room.handoff.waiting", { name: entry.toName })}
              {entry.note ? ` · ${entry.note}` : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
