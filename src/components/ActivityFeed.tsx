import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check, CheckCircle2, ChevronRight, CircleAlert, FileText, MessageSquare,
  RefreshCw, Scale, Settings2, Table2, X, XCircle,
} from "lucide-react";

import { buildReview, type ReviewRange } from "@/lib/daily-review";
import { feedTime, filterFeedItems, groupFeedByDay, type FeedFilter, type FeedItem, type FeedKind } from "@/lib/activity-feed";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { shelfDownload } from "@/lib/results-shelf";
import { useShowThreads } from "@/lib/thread-preferences";
import { api, openBot, openThread, useStore } from "@/state/store";
import { openInbox } from "@/state/inbox";
import { refreshNeedsYou } from "@/state/team-people";
import type { LocaleKey } from "@/locales";

const FILTERS: FeedFilter[] = ["all", "needs", "results", "done", "decisions"];

const KIND_KEY: Record<FeedKind, LocaleKey> = {
  needs: "feed.kind.needs",
  result: "feed.kind.result",
  done: "feed.kind.done",
  failed: "feed.kind.failed",
  decision: "feed.kind.decision",
  change: "feed.kind.change",
};

function stamp(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function rowIcon(item: FeedItem) {
  const props = { size: 14, "aria-hidden": true, className: "shrink-0 text-ink-secondary" } as const;
  switch (item.kind) {
    case "needs":
      return <CircleAlert {...props} className="shrink-0 text-warning" />;
    case "result": {
      const kind = item.target.type === "result" ? item.target.entry.kind : "table";
      if (kind === "data") return <Table2 {...props} />;
      if (kind === "file") return <FileText {...props} />;
      return <MessageSquare {...props} />;
    }
    case "done":
      return <CheckCircle2 {...props} className="shrink-0 text-success" />;
    case "failed":
      return <XCircle {...props} className="shrink-0 text-danger" />;
    case "decision":
      return item.decision === "approved" ? <Check {...props} className="shrink-0 text-success" />
        : item.decision === "declined" ? <X {...props} className="shrink-0 text-danger" />
        : <Scale {...props} />;
    case "change":
      return <Settings2 {...props} />;
  }
}

/** Home's recurring "what happened" surface: the day's or week's review in
 * plain words, the results shelf, and one timeline of finished work, results,
 * open needs, decisions and changes. Every line opens the thing it came from;
 * every number in the review opens the lines behind it. */
export function ActivityFeed({ items, adminError, onRefreshAdmin, children }: {
  items: FeedItem[];
  adminError: string | null;
  onRefreshAdmin: () => void;
  children?: ReactNode;
}) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [range, setRange] = useState<ReviewRange>("day");
  const [spend, setSpend] = useState<{ usd: number | null; loaded: boolean }>({ usd: null, loaded: false });
  const timelineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    const now = new Date();
    const to = stamp(now);
    const from = range === "week" ? stamp(new Date(now.getTime() - 6 * 24 * 60 * 60_000)) : to;
    void api<{ groups?: Array<{ costUsd?: number | null }> }>(`/api/usage?from=${from}&to=${to}&groupBy=day`)
      .then((body) => {
        if (!alive) return;
        const groups = Array.isArray(body?.groups) ? body.groups : [];
        const costs = groups.map((group) => group.costUsd).filter((cost): cost is number => typeof cost === "number");
        setSpend({ usd: costs.length > 0 ? costs.reduce((a, b) => a + b, 0) : null, loaded: true });
      })
      .catch(() => {
        if (alive) setSpend({ usd: null, loaded: false });
      });
    return () => {
      alive = false;
    };
  }, [range]);

  const review = useMemo(() => buildReview(items, range, Date.now(), spend, adminError === null), [items, range, spend, adminError]);
  const shown = useMemo(() => filterFeedItems(items, filter), [items, filter]);
  const days = useMemo(() => groupFeedByDay(shown, new Date()), [shown]);

  const openTarget = (item: FeedItem) => {
    const target = item.target;
    if (target.type === "activity") {
      dispatch({ type: "toggleAppSettings", open: true, section: "activity" });
      return;
    }
    if (target.type === "inbox") {
      openInbox({ reading: target.rowId });
      return;
    }
    if (target.type === "result") {
      const entry = target.entry;
      if (entry.kind === "data" && entry.cardId) {
        dispatch({ type: "openDataResult", botId: entry.resultBotId ?? entry.botId, cardId: entry.cardId });
        return;
      }
      if (entry.kind === "file") {
        const download = shelfDownload(entry);
        if (download) window.open(download.url, "_blank", "noopener");
        return;
      }
      const bot = state.bots.find((candidate) => candidate.id === entry.botId);
      if (bot) openBot(dispatch, bot, showThreads);
      else dispatch({ type: "select", id: entry.botId });
      dispatch({ type: "focusMessage", threadId: entry.threadId, messageId: entry.messageId });
      return;
    }
    const bot = state.bots.find((candidate) => candidate.id === target.botId);
    if (!bot) return;
    if (target.threadId === bot.threadId) openBot(dispatch, bot, showThreads);
    else openThread(dispatch, { botId: bot.id, threadId: target.threadId }, state, showThreads);
    if (target.messageId) dispatch({ type: "focusMessage", threadId: target.threadId, messageId: target.messageId });
    if (target.markRead) {
      const group = state.groups.find((one) => one.threadId === target.threadId || one.tasks?.some((task) => task.threadId === target.threadId));
      void (group
        ? api(`/api/groups/${group.id}/read`, { method: "POST", body: JSON.stringify({ threadId: target.threadId }) })
        : api(`/api/bots/${target.botId}/read`, { method: "POST", body: JSON.stringify({ threadId: target.threadId }) }))
        .then(() => refreshNeedsYou())
        .catch(() => {});
    }
  };

  const openReviewLine = (line: { filter?: FeedFilter; settings?: "activity" | "ai-models" }) => {
    if (line.settings) {
      dispatch({ type: "toggleAppSettings", open: true, section: line.settings });
      return;
    }
    if (line.filter) {
      setFilter(line.filter);
      timelineRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex items-center gap-1" role="group" aria-label={t("review.today")}>
          {(["day", "week"] as const).map((choice) => (
            <button key={choice} type="button" aria-pressed={range === choice} onClick={() => setRange(choice)}
              className={cn("ui-button ui-button-sm ui-button-pill touch:min-h-10", range === choice && "bg-raised")}>
              {t(choice === "day" ? "review.today" : "review.week")}
            </button>
          ))}
        </div>
        <ul className="mt-2 flex flex-col">
          {review.lines.map((line) => (
            <li key={line.id}>
              <button type="button" disabled={!line.filter && !line.settings} onClick={() => openReviewLine(line)}
                className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:hover:bg-transparent">
                <span className="min-w-0 flex-1 truncate text-[13px] leading-[18px] text-ink">{line.text}</span>
                {(line.filter || line.settings) && <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary rtl:-scale-x-100" />}
              </button>
            </li>
          ))}
        </ul>
        {review.partial && <p className="mt-1 px-3 text-[12px] leading-4 text-ink-tertiary">{t("review.partial")}</p>}
        {adminError && <p role="alert" className="mt-1 px-3 text-[12px] leading-4 text-danger">{t("feed.loadError")}</p>}
      </div>

      {children}

      <div ref={timelineRef}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-medium leading-[18px] text-ink-secondary">{t("feed.activityTitle")}</h3>
          <button type="button" onClick={onRefreshAdmin} aria-label={t("feed.refresh")} title={t("feed.refresh")}
            className="cursor-pointer rounded-md p-2 text-ink-secondary hover:bg-control hover:text-ink">
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t("feed.activityTitle")}>
          {FILTERS.map((choice) => (
            <button key={choice} type="button" aria-pressed={filter === choice} onClick={() => setFilter(choice)}
              className={cn("ui-button ui-button-sm ui-button-pill touch:min-h-10", filter === choice && "bg-raised")}>
              {t(`feed.filter.${choice}`)}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="mt-3 text-[13px] leading-[18px] text-ink-secondary">{t("feed.empty")}</p>
        ) : (
          days.map((day) => (
            <div key={day.key} className="mt-3">
              <h4 className="text-[12px] font-medium leading-4 text-ink-tertiary">{day.label}</h4>
              <ul className="mt-1 flex flex-col">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => openTarget(item)} aria-label={`${t(KIND_KEY[item.kind])}: ${item.title}`}
                      className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                      {rowIcon(item)}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium leading-[18px] text-ink">{item.title}</span>
                        {item.detail && <span className="block truncate text-[12px] leading-4 text-ink-secondary">{item.detail}</span>}
                      </span>
                      <span className="shrink-0 text-[12px] leading-4 tabular-nums text-ink-tertiary">{feedTime(item.at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        <div className="mt-3 flex flex-wrap gap-2 px-3">
          <button type="button" onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "activity" })}
            className="ui-button ui-button-sm touch:min-h-10">
            {t("feed.fullLog")}
          </button>
          <button type="button" onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "ai-models" })}
            className="ui-button ui-button-sm touch:min-h-10">
            {t("settings.page.spending")}
          </button>
        </div>
      </div>
    </div>
  );
}
