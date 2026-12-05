import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { t } from "@/lib/i18n";
import { currentTaskBot, useStore } from "@/state/store";
import type { PaneState } from "@/state/panes";
import { ChatView } from "./ChatView";
import { GroupView } from "./GroupView";
import { HandoffExchangeHost } from "./HandoffExchange";

const WIDTHS_KEY = "sanremes-pane-widths";
const MIN_FRACTION = 0.15;
const STEP = 0.05;

function readWidths(count: number): number[] {
  try {
    const stored = JSON.parse(localStorage.getItem(WIDTHS_KEY) ?? "null") as unknown;
    if (Array.isArray(stored) && stored.length === count
      && stored.every((width) => typeof width === "number" && width >= MIN_FRACTION)
      && Math.abs(stored.reduce<number>((sum, width) => sum + (width as number), 0) - 1) < 0.02) return stored as number[];
  } catch {
  }
  return Array.from({ length: count }, () => 1 / count);
}

/** Keep the widths a person set when a pane opens or closes: the new pane takes an equal share, the rest keep theirs. */
function adjustWidths(previous: readonly number[], count: number): number[] {
  if (previous.length === count) return [...previous];
  if (count === 0) return [];
  if (previous.length === 0) return Array.from({ length: count }, () => 1 / count);
  if (count > previous.length) {
    const kept = previous.map((width) => width * (count - 1) / count);
    return [...kept, 1 / count];
  }
  const kept = previous.slice(0, count);
  const sum = kept.reduce((total, width) => total + width, 0);
  return kept.map((width) => width / sum);
}

function persistWidths(widths: readonly number[]): void {
  try {
    localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths));
  } catch {
  }
}

/** Conversations open side by side: each pane is a full chat with its own composer. */
export function MultiPaneView() {
  const { state, dispatch } = useStore();
  const panes = state.panes.panes;
  const activeId = state.panes.activeId;
  const [widths, setWidths] = useState<number[]>(() => readWidths(panes.length));
  const containerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ index: number; startX: number; start: readonly number[]; rtl: boolean } | null>(null);

  useEffect(() => {
    setWidths((previous) => adjustWidths(previous, panes.length));
  }, [panes.length]);

  const resizePair = (index: number, delta: number, commit: boolean): void => {
    setWidths((previous) => {
      if (index < 0 || index >= previous.length - 1) return previous;
      const pair = previous[index]! + previous[index + 1]!;
      const left = Math.min(Math.max(previous[index]! + delta, MIN_FRACTION), pair - MIN_FRACTION);
      const next = [...previous];
      next[index] = left;
      next[index + 1] = pair - left;
      if (commit) persistWidths(next);
      return next;
    });
  };

  const onSeparatorDown = (index: number) => (event: ReactPointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    drag.current = { index, startX: event.clientX, start: widths,
      rtl: getComputedStyle(container).direction === "rtl" };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onSeparatorMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    const container = containerRef.current;
    if (!current || !container || container.clientWidth === 0) return;
    const delta = (event.clientX - current.startX) / container.clientWidth * (current.rtl ? -1 : 1);
    const pair = current.start[current.index]! + current.start[current.index + 1]!;
    const left = Math.min(Math.max(current.start[current.index]! + delta, MIN_FRACTION), pair - MIN_FRACTION);
    setWidths((previous) => {
      const next = [...previous];
      next[current.index] = left;
      next[current.index + 1] = pair - left;
      return next;
    });
  };
  const onSeparatorUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    persistWidths(widths);
  };
  const onSeparatorKey = (index: number) => (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const rtl = containerRef.current ? getComputedStyle(containerRef.current).direction === "rtl" : false;
    const step = event.key === "ArrowLeft" ? -STEP : event.key === "ArrowRight" ? STEP : 0;
    if (!step) return;
    event.preventDefault();
    resizePair(index, step * (rtl ? -1 : 1), true);
  };

  return (
    <div ref={containerRef} data-multi-pane className="flex min-h-0 min-w-0 flex-1">
      {panes.map((pane, index) => (
        <div key={pane.threadId} className="contents">
          <PaneView pane={pane} active={pane.threadId === activeId} width={widths[index] ?? 1 / panes.length}
            onFocus={() => dispatch({ type: "focusPane", threadId: pane.threadId })}
            onClose={() => dispatch({ type: "closePane", threadId: pane.threadId })} />
          {index < panes.length - 1 && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t("panes.resize")}
              aria-valuemin={Math.round(MIN_FRACTION * 100)}
              aria-valuemax={Math.round((1 - MIN_FRACTION) * 100)}
              aria-valuenow={Math.round((widths[index] ?? 1 / panes.length) * 100)}
              tabIndex={0}
              onKeyDown={onSeparatorKey(index)}
              onPointerDown={onSeparatorDown(index)}
              onPointerMove={onSeparatorMove}
              onPointerUp={onSeparatorUp}
              onPointerCancel={onSeparatorUp}
              className="z-10 w-1.5 shrink-0 cursor-col-resize touch-none hover:bg-accent/40 focus-visible:bg-accent/60"
            />
          )}
        </div>
      ))}
    </div>
  );
}

function PaneView({ pane, active, width, onFocus, onClose }: {
  pane: PaneState; active: boolean; width: number; onFocus: () => void; onClose: () => void;
}) {
  const { state, dispatch } = useStore();
  const sectionRef = useRef<HTMLElement>(null);
  const focusedLoad = useRef<string | undefined>(undefined);
  const bot = pane.kind === "bot" ? state.bots.find((candidate) => candidate.id === pane.ownerId) : undefined;
  const group = pane.kind === "group" ? state.groups.find((candidate) => candidate.id === pane.ownerId) : undefined;
  const botTask = bot?.tasks?.find((candidate) => candidate.threadId === pane.threadId);
  const groupTask = group?.tasks?.find((candidate) => candidate.threadId === pane.threadId);
  const task = botTask ?? groupTask;
  const openedBot = bot && botTask ? { ...currentTaskBot(bot, pane.threadId), messages: pane.messages, activeLeafId: pane.activeLeafId, hasMore: false } : null;
  const openedGroup = group && groupTask ? { ...group, threadId: pane.threadId, messages: pane.messages, hasMore: false,
    working: groupTask.working ?? false, busyBotId: groupTask.busyBotId ?? null,
    turnStartedAt: null, pinnedCwd: groupTask.pinnedCwd, pinnedMessageId: groupTask.pinnedMessageId } : null;
  const title = task?.title ?? bot?.name ?? group?.name ?? pane.threadId;
  const ownerName = bot?.name ?? group?.name ?? "";

  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!pane.focusComposer || !section) return;
    if (focusedLoad.current === pane.loadId && document.activeElement !== section) return;
    focusedLoad.current = pane.loadId;
    (section.querySelector<HTMLTextAreaElement>('[data-tour="composer"] textarea:not([disabled])') ?? section).focus();
  }, [pane.focusComposer, pane.loadId, pane.loading]);

  return (
    <section ref={sectionRef} aria-label={title} data-pane={pane.threadId} data-pane-active={active || undefined}
      onMouseDown={onFocus}
      style={{ flexGrow: width, flexShrink: 1, flexBasis: 0 }}
      className="relative flex h-full min-w-0 flex-col bg-app">
      {active && <div aria-hidden className="absolute inset-x-0 top-0 z-10 h-0.5 bg-accent" />}
      <header className="flex shrink-0 items-center gap-2 border-b border-hairline px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 dir="auto" title={title} className="truncate text-[14px] font-semibold leading-5 text-ink">{title}</h2>
          {ownerName && <p dir="auto" className="truncate text-[12px] leading-4 text-ink-secondary">{ownerName}</p>}
        </div>
        <button type="button" aria-label={t("panes.closePane")} title={t("panes.closePane")}
          className="ui-icon-button shrink-0" onClick={onClose}><X size={16} aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 flex-1">
        {pane.loading ? <p className="p-4 text-sm text-ink-secondary">{t("chat.loadingFork")}</p>
          : pane.loadFailed ? <div className="flex items-center gap-3 p-4 text-sm text-ink-secondary">
            <span>{t("chat.forkUnavailable")}</span>
            <button type="button" className="rounded px-2 py-1 text-ink hover:bg-raised"
              onClick={() => dispatch({ type: "openPane", kind: pane.kind, ownerId: pane.ownerId, threadId: pane.threadId, focusComposer: pane.focusComposer })}>
              {t("chat.retry")}
            </button>
          </div>
          : openedBot ? <HandoffExchangeHost bot={openedBot}><ChatView key={pane.threadId} bot={openedBot} inPanel /></HandoffExchangeHost>
            : openedGroup ? <GroupView key={pane.threadId} group={openedGroup} inPanel />
              : <p className="p-4 text-sm text-ink-secondary">{t("chat.forkUnavailable")}</p>}
      </div>
    </section>
  );
}
