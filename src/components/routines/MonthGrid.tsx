import { useMemo } from "react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { SANREMES_COLORS } from "@/lib/mascot";
import { addDays, monthRange, startOfDay } from "@/lib/routine-calendar";
import { dayName, niceTime } from "@/lib/schedule-label";
import type { BotApartFromTurns, GroupApartFromTurns } from "@/state/apart-from-turns";
import type { CalendarEventItem } from "../RoutineCalendarPage";

const MAX_CHIPS_PER_DAY = 3;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

export function MonthGrid({ anchor, items, bots, groups, selectedId, onOpen, onSelectDay }: {
  anchor: number;
  items: CalendarEventItem[];
  bots: readonly BotApartFromTurns[];
  groups: readonly GroupApartFromTurns[];
  selectedId?: string;
  onOpen: (item: CalendarEventItem) => void;
  onSelectDay: (day: number) => void;
}) {
  const { start, end, weeks } = useMemo(() => monthRange(anchor), [anchor]);
  const today = startOfDay(Date.now());
  const byDay = useMemo(() => {
    const map = new Map<number, CalendarEventItem[]>();
    for (const item of items) {
      const day = startOfDay(item.at);
      const list = map.get(day) ?? [];
      list.push(item);
      map.set(day, list);
    }
    for (const list of map.values()) list.sort((left, right) => left.at - right.at);
    return map;
  }, [items]);
  const chipOf = (item: CalendarEventItem) => {
    const isCall = item.kind === "call";
    const run = item.kind === "routine" ? item.run : null;
    const routine = item.kind === "routine" ? item.routine : null;
    const owner = bots.find((bot) => bot.id === (isCall ? item.call.botIds[0] : run?.botId ?? routine?.botId));
    const room = !isCall && (run?.target ?? routine?.target) === "room-goal"
      ? groups.find((group) => group.id === (run?.groupId ?? routine?.groupId)) : undefined;
    return {
      name: isCall ? item.call.name : run?.routineName ?? routine?.name ?? t("routines.event.automation"),
      color: isCall ? "var(--color-accent)" : owner ? SANREMES_COLORS[owner.color] : "var(--color-ink-tertiary)",
      attention: Boolean(run && ["failed", "missed", "waiting"].includes(run.status))
        || Boolean(item.kind === "routine" && !run && item.needsYou),
      who: isCall ? undefined : room?.name ?? owner?.name,
    };
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="grid grid-cols-7 border-b border-hairline/30">
        {WEEKDAYS.map((day) => (
          <div key={day} className="px-2 py-1.5 text-center text-[12px] font-medium text-ink-secondary">{dayName(day)}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {weeks.flatMap((week) => Array.from({ length: 7 }, (_, index) => {
          const day = addDays(week, index);
          const dayItems = byDay.get(day) ?? [];
          const inMonth = day >= start && day < end;
          const isToday = day === today;
          const shown = dayItems.slice(0, MAX_CHIPS_PER_DAY);
          const rest = dayItems.length - shown.length;
          return (
            <div key={day} className={cn("min-h-[96px] border-b border-r border-hairline/30 p-1", !inMonth && "bg-inset/50")}>
              <button type="button" onClick={() => onSelectDay(day)} aria-label={t("routines.month.openDay", { date: new Date(day).toLocaleDateString() })}
                className={cn("flex size-6 items-center justify-center rounded-full text-[12px] font-medium", isToday ? "bg-accent text-accent-ink" : inMonth ? "text-ink hover:bg-raised" : "text-ink-tertiary hover:bg-raised")}>
                {new Date(day).getDate()}
              </button>
              <div className="mt-1 flex flex-col gap-1">
                {shown.map((item) => {
                  const chip = chipOf(item);
                  const details = [chip.name, niceTime(item.at), chip.who].filter(Boolean).join(" · ");
                  return (
                    <button key={item.id} type="button" title={details} onClick={() => onOpen(item)}
                      className={cn("flex min-w-0 items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] leading-tight hover:brightness-110", selectedId === item.id && "ring-1 ring-accent")}
                      style={{ background: "color-mix(in srgb, transparent 82%, currentColor)", color: chip.color }}>
                      <span data-event-status={chip.attention ? "needs-you" : "working"} className={cn("size-1.5 shrink-0 rounded-full", chip.attention ? "bg-warning" : "bg-success")} />
                      <span className="shrink-0 text-ink-tertiary">{niceTime(item.at)}</span>
                      <span className="truncate text-ink">{chip.name}</span>
                    </button>
                  );
                })}
                {rest > 0 && (
                  <button type="button" onClick={() => onSelectDay(day)} className="px-1.5 py-0.5 text-left text-[11px] font-medium text-ink-secondary hover:text-ink">
                    {t("routines.month.moreEvents", { count: rest })}
                  </button>
                )}
              </div>
            </div>
          );
        }))}
      </div>
    </div>
  );
}
