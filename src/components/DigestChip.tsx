import { useId, useState } from "react";
import { ChevronDown, ClipboardList, History } from "lucide-react";

import { cn } from "@/lib/cn";
import { intlLocale, t } from "@/lib/i18n";
import { memoInLocale } from "@/lib/locale-memo";
import { relativeTime } from "@/lib/memory";
import { formatDuration } from "@/lib/usage-trace";
import type { LocaleKey } from "@/locales";
import { api } from "@/state/api";
import type { Message } from "@/state/store";
import { traceRootId } from "../../shared/usage-trace";
import { EXCERPT_SUMMARY_HEADER } from "../../shared/wire";
import { TraceDialog } from "./lazy-screens";

const WORK_KEY: Record<"noFiles" | "oneFile" | "files", Record<"oneTool" | "tools", LocaleKey>> = {
  noFiles: { oneTool: "chat.digestChipNoFilesOne", tools: "chat.digestChipNoFiles" },
  oneFile: { oneTool: "chat.digestChipOneEach", tools: "chat.digestChipOneFile" },
  files: { oneTool: "chat.digestChipOneTool", tools: "chat.digestChip" },
};
const one = (count: number | string) => String(count) === "1";

export const DigestChip = memoInLocale(function DigestChip({ message, botId, cwd }: { message: Message; botId?: string; cwd?: string | null }) {
  const [tracing, setTracing] = useState(false);
  const digest = message.digest;
  if (!digest) return null;
  const files = digest.files ? digest.files.changed.length + digest.files.added.length + digest.files.deleted.length + (digest.files.truncated ?? 0) : null;
  const worked = digest.tools.length || digest.toolCalls || digest.toolsDropped || files || digest.memory.length || digest.memoryDropped;
  const tools = digest.toolCalls ?? `${digest.tools.reduce((n, tool) => n + tool.count, 0)}${digest.toolsDropped ? "+" : ""}`;
  const label = [
    digest.durationMs > 0 ? t("trace.workedFor", { duration: formatDuration(digest.durationMs) }) : null,
    worked ? t(WORK_KEY[files === null ? "noFiles" : one(files) ? "oneFile" : "files"][one(tools) ? "oneTool" : "tools"], { tools, files: files ?? 0 }) : null,
  ].filter(Boolean).join(" · ");
  if (!label) return null;
  return (
    <div className="flex flex-col items-start gap-1" data-testid="digest-chip">
      <span
        title={message.text ?? t("chat.digestTitle")}
        className="ui-chip max-w-[min(520px,100%)] border border-hairline/40 bg-panel text-ink-secondary"
      >
        <ClipboardList size={12} />
        <span className="truncate">{label}</span>
        <button type="button" onClick={() => setTracing(true)} className="shrink-0 text-accent hover:underline" data-testid="view-trace">
          {t("trace.view")}
        </button>
      </span>
      {digest.files && botId && cwd ? <CheckpointList botId={botId} cwd={cwd} /> : null}
      {tracing && <TraceDialog id={traceRootId(digest.threadId, digest.turnId)} at={digest.at} onClose={() => setTracing(false)} />}
    </div>
  );
});

type CheckpointEntry = { hash: string; label: string; at: number };

function CheckpointList({ botId, cwd }: { botId: string; cwd: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<CheckpointEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [restored, setRestored] = useState<string | null>(null);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const listId = useId();

  const load = () => {
    setLoading(true);
    setFailed(false);
    api<{ checkpoints?: CheckpointEntry[] }>(`/api/workspaces/checkpoints?botId=${encodeURIComponent(botId)}&cwd=${encodeURIComponent(cwd)}`)
      .then((answer) => setEntries(answer.checkpoints ?? []), () => setFailed(true))
      .finally(() => setLoading(false));
  };
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && entries === null && !loading) load();
  };
  const restore = (hash: string) => {
    setRestoring(hash);
    setRestoreFailed(false);
    setRestored(null);
    api<{ restored?: boolean }>("/api/workspaces/checkpoints/restore", {
      method: "POST",
      body: JSON.stringify({ botId, cwd, hash }),
    })
      .then((answer) => {
        if (answer.restored) setRestored(hash);
        else setRestoreFailed(true);
      }, () => setRestoreFailed(true))
      .finally(() => setRestoring(null));
  };

  return (
    <div className="w-full max-w-[min(520px,100%)]">
      <button
        type="button" onClick={toggle} aria-expanded={open} aria-controls={listId}
        className="flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[13px] text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
      >
        <History size={14} aria-hidden="true" />
        {t("chat.checkpoints.title")}
        <ChevronDown size={12} aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>
      <div id={listId} hidden={!open} className="mt-1 rounded-xl border border-hairline/40 bg-panel px-3 py-2">
        {loading ? (
          <p className="text-[13px] text-ink-secondary">{t("chat.checkpoints.loading")}</p>
        ) : failed ? (
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-ink-secondary">
            {t("chat.checkpoints.loadFailed")}
            <button type="button" onClick={load} className="font-medium text-accent hover:underline">{t("chat.checkpoints.retry")}</button>
          </p>
        ) : entries !== null && entries.length === 0 ? (
          <p className="text-[13px] text-ink-secondary">{t("chat.checkpoints.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {(entries ?? []).map((entry) => (
              <li key={entry.hash} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate text-ink" title={entry.label}>{entry.label}</span>
                <time className="shrink-0 text-[12px] text-ink-tertiary tabular-nums" dateTime={new Date(entry.at).toISOString()} title={new Date(entry.at).toLocaleString(intlLocale())}>{relativeTime(entry.at)}</time>
                {restored === entry.hash ? (
                  <span role="status" className="shrink-0 text-[12px] font-medium text-success">{t("chat.checkpoints.restored")}</span>
                ) : (
                  <button type="button" onClick={() => restore(entry.hash)} disabled={restoring !== null} className="ui-button ui-button-sm shrink-0">
                    {restoring === entry.hash ? t("chat.checkpoints.restoring") : t("chat.checkpoints.restore")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {restoreFailed && (
          <p role="status" className="mt-2 text-[12px] text-danger">{t("chat.checkpoints.restoreFailed")}</p>
        )}
      </div>
    </div>
  );
}

const COMPACTION_CHIP = "max-w-[600px] rounded-xl border border-hairline/40 bg-panel px-3 py-2 text-[12px] text-ink-secondary";

export function CompactionChip({ message, onNewChat }: { message: Message; onNewChat?: () => void }) {
  if (message.compaction?.fresh) {
    return (
      <div role="separator" data-testid="fresh-start-divider" className="flex w-full items-center gap-3 py-1 text-[12px] text-ink-secondary">
        <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
        <span className="text-center"><span className="font-medium">{t("chat.startFresh.divider")}</span> · {t("chat.startFresh.dividerHint")}</span>
        <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
      </div>
    );
  }
  const excerpts = message.compaction?.summary.startsWith(EXCERPT_SUMMARY_HEADER);
  const chip = message.compaction ? (
    <details className={COMPACTION_CHIP} data-testid="compaction-chip">
      <summary className="cursor-pointer font-medium">{t(excerpts ? "chat.compactionExcerptTitle" : "chat.compactionTitle")}</summary>
      <p className="mt-2">{t(excerpts ? "chat.compactionExcerptHint" : "chat.compactionHint")}</p>
      <p className="mt-2 whitespace-pre-wrap break-words">{message.compaction.summary}</p>
    </details>
  ) : message.engineCompaction ? (
    <div className={COMPACTION_CHIP} data-testid="engine-compaction-chip">
      <p className="font-medium">{t("chat.engineCompactionTitle")}</p>
      <p className="mt-1">{t("chat.engineCompactionHint")}</p>
    </div>
  ) : null;
  if (!chip || !onNewChat) return chip;
  return (
    <div>
      {chip}
      <p className="mt-1 flex flex-wrap items-center gap-x-2 px-3 text-[12px] text-ink-secondary" data-testid="new-chat-hint">
        {t("chat.newChatHint")}
        <button type="button" onClick={onNewChat} className="font-medium text-accent hover:underline">{t("chat.newChatHintButton")}</button>
      </p>
    </div>
  );
}
