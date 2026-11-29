import { useEffect, useState } from "react";
import { GitBranch, X } from "lucide-react";

import { landOnSearchHit, previewSearchHit, type SearchHitPreview } from "@/lib/focus-message";
import { t } from "@/lib/i18n";
import type { SearchHit } from "@/lib/search-hit";
import { useShowThreads } from "@/lib/thread-preferences";
import { formatTime, useStore } from "@/state/store";

function matchParts(text: string, match: string): [string, string, string] {
  if (!match) return [text, "", ""];
  const at = text.indexOf(match);
  if (at < 0) return [text, "", ""];
  return [text.slice(0, at), match, text.slice(at + match.length)];
}

/** Read-only: opening this changes nothing; continuing from the version is an explicit action. */
export function SearchHitPreviewDialog({ hit, onClose, onLanded }: {
  hit: SearchHit;
  onClose: () => void;
  onLanded: () => void;
}) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [preview, setPreview] = useState<SearchHitPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [landing, setLanding] = useState(false);
  const matchText = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength);
  const bot = hit.botId ? state.bots.find((candidate) => candidate.id === hit.botId) : undefined;

  useEffect(() => {
    let alive = true;
    setPreview(null);
    setError(null);
    previewSearchHit(hit)
      .then((found) => { if (alive) setPreview(found); })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : String(cause)); });
    return () => { alive = false; };
  }, [hit]);

  const land = async () => {
    setLanding(true);
    try {
      await landOnSearchHit(hit, state, dispatch, showThreads);
      onLanded();
    } catch (cause) {
      dispatch({ type: "error", message: cause instanceof Error ? cause.message : String(cause) });
      setLanding(false);
    }
  };

  return (
    <div
      className="ui-scrim fixed inset-0 z-[60] flex items-center justify-center p-4"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="search-preview-title"
        data-search-preview=""
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
        className="ui-modal animate-pop-in flex max-h-[min(640px,calc(100vh-32px))] w-[560px] max-w-full flex-col overflow-hidden text-left"
      >
        <div className="flex h-[52px] shrink-0 items-center gap-2 pl-4 pr-3">
          <h2 id="search-preview-title" className="min-w-0 flex-1 truncate text-[14px] font-semibold leading-[22px] text-ink">
            {hit.from ?? hit.name}
          </h2>
          {!hit.onActivePath && (
            <span className="flex shrink-0 items-center gap-1 text-[11px] text-ink-secondary">
              <GitBranch size={10} /> {t("search.otherVersion")}
            </span>
          )}
          <span className="shrink-0 text-[12px] tabular-nums text-ink-secondary">{formatTime(hit.at)}</span>
          <button type="button" autoFocus onClick={onClose} aria-label={t("common.close")} title={t("common.close")}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
            <X size={16} />
          </button>
        </div>
        <div className="ui-modal-divider shrink-0" />
        <div className="min-h-0 flex-1 overflow-y-auto p-4 [scrollbar-width:thin]">
          {!preview && !error && <p className="text-[13px] text-ink-secondary">{t("common.checking")}</p>}
          {error && <p role="alert" className="text-[13px] text-danger">{t("search.failed", { error })}</p>}
          {preview && preview.messages.length === 0 && !error && (
            <p className="text-[13px] text-ink-secondary">{t("search.noMatch", { query: matchText })}</p>
          )}
          {preview?.messages.map((message) => {
            const isHit = message.id === hit.messageId;
            const [before, match, after] = isHit ? matchParts(message.text ?? "", matchText) : [message.text ?? "", "", ""];
            return (
              <div key={message.id} data-search-preview-hit={isHit || undefined}
                className={isHit ? "mb-2 rounded-xl bg-accent/10 px-3 py-2 ring-1 ring-accent/40" : "mb-2 px-3 py-2"}>
                <div className="text-[11px] font-medium text-ink-secondary">
                  {message.role === "user" ? t("search.you") : (bot?.name ?? hit.from ?? hit.name)}
                </div>
                <div dir="auto" className="mt-0.5 whitespace-pre-wrap text-[13px] leading-snug text-ink">
                  {isHit ? <>{before}<mark className="rounded-sm bg-accent/25 px-0.5 text-ink">{match}</mark>{after}</> : message.text}
                </div>
              </div>
            );
          })}
        </div>
        <div className="ui-modal-divider shrink-0" />
        <div className="flex shrink-0 items-center justify-end gap-2 px-4 py-3">
          <button type="button" onClick={onClose} className="ui-button ui-button-sm touch:min-h-10">
            {t("common.close")}
          </button>
          <button type="button" onClick={() => void land()} disabled={landing || !preview}
            className="ui-button ui-button-sm ui-button-primary touch:min-h-10 disabled:opacity-50">
            {landing ? t("search.landing") : hit.onActivePath ? t("search.openInChat") : t("search.continueFromVersion")}
          </button>
        </div>
      </div>
    </div>
  );
}
