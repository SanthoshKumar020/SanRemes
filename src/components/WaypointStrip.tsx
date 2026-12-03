import { useEffect, useState } from "react";
import { ChevronRight, Hourglass } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { formatElapsed } from "@/lib/working-time";
import { fetchRunning, type Waypoint } from "@/lib/running-tasks";
import { openThread, useStore } from "@/state/store";
import { useStoreDispatch } from "@/state/store-select";
import { useShowThreads } from "@/lib/thread-preferences";

/** Who waits on what, with reminders: work parked on the person's answer, oldest first.
 * An overdue wait is one past its reminder window. Quiet when nothing waits. */
export function WaypointStrip() {
  const { state } = useStore();
  const dispatch = useStoreDispatch();
  const showThreads = useShowThreads();
  const [waypoints, setWaypoints] = useState<Waypoint[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void fetchRunning()
      .then((payload) => { if (!cancelled) setWaypoints(payload.waypoints ?? []); })
      .catch(() => { if (!cancelled) setWaypoints([]); });
    load();
    const poll = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(poll); };
  }, []);

  if (!waypoints || waypoints.length === 0) return null;
  const open = (point: Waypoint) => {
    if (!point.threadId) return;
    openThread(dispatch, { botId: point.botId, threadId: point.threadId }, state, showThreads);
  };
  return (
    <section data-home-section="waypoints" aria-label={t("waypoint.title")}>
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("waypoint.title")}</h2>
      <ul className="mt-2 flex flex-col">
        {waypoints.map((point) => (
          <li key={point.id}>
            <button type="button" onClick={() => open(point)} disabled={!point.threadId}
              className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:hover:bg-transparent">
              <Hourglass size={14} aria-hidden="true" className={cn("shrink-0", point.overdue ? "text-warning" : "text-ink-tertiary")} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium leading-[18px] text-ink">
                  {t("waypoint.waiting", { bot: point.botName ?? point.botId, what: point.what })}
                </span>
                <span className={cn("block truncate text-[12px] leading-4", point.overdue ? "text-warning" : "text-ink-secondary")}>
                  {point.overdue
                    ? t("waypoint.overdue", { elapsed: formatElapsed(Date.now() - point.remindAt) })
                    : t("waypoint.waitingFor", { elapsed: formatElapsed(Date.now() - point.since) })}
                </span>
              </span>
              {point.threadId && <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary rtl:-scale-x-100" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">{t("waypoint.count", { count: waypoints.length })}</p>
    </section>
  );
}
