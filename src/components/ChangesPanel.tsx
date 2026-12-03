// The bot's working folder as a list of commits, newest first: each one as a plain per-file diff summary, with
// the newest as a "what shipped" summary in plain words. Lives in the Computer panel's Files tab, under the
// folder and the files changed in this chat: it is the record of what the agent changed.
import { useEffect, useState } from "react";
import { GitCommitHorizontal } from "lucide-react";
import type { GitCommitFile, GitCommitSummary, RecentCommitsResponse } from "../../shared/git-commits.ts";
import { t } from "@/lib/i18n";
import { relativeTime } from "@/lib/memory";
import { api, useStore, type Bot } from "@/state/store";

const LIMIT = 20;
const FILES_SHOWN = 8;

function fileSummary(file: GitCommitFile): string {
  return file.added === 0 && file.removed === 0 ? file.path : `${file.path} (+${file.added} −${file.removed})`;
}

function totalsLine(commit: GitCommitSummary): string {
  const files = commit.files.length === 1
    ? t("computer.files.changes.filesOne")
    : t("computer.files.changes.filesMany", { count: commit.files.length });
  return `${files} · +${commit.added} −${commit.removed}`;
}

export function ChangesPanel({ bot }: { bot: Bot }) {
  const { dispatch } = useStore();
  const [answer, setAnswer] = useState<RecentCommitsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let alive = true;
    setAnswer(null);
    setFailed(false);
    api<RecentCommitsResponse>(`/api/git/recent-commits?threadId=${encodeURIComponent(bot.threadId)}&limit=${LIMIT}`)
      .then((response) => { if (alive) setAnswer(response); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [bot.threadId, tries]);
  const askReview = (commit: GitCommitSummary) => {
    dispatch({
      type: "send", botId: bot.id, threadId: bot.threadId,
      text: t("computer.files.changes.reviewPrompt", {
        hash: commit.shortHash, message: commit.message, files: commit.files.map(fileSummary).join(", "),
      }),
    });
    setAsked((prev) => new Set([...prev, commit.hash]));
  };
  const askSetup = () => dispatch({
    type: "send", botId: bot.id, threadId: bot.threadId, text: t("computer.files.changes.setupGitPrompt"),
  });
  const commits = answer?.state === "ok" ? answer.commits : [];
  const newest = commits[0];
  return (
    <section data-changes-panel aria-label={t("computer.files.changes.title")} className="mt-3 rounded-xl bg-card p-4">
      <div className="flex items-center gap-2">
        <GitCommitHorizontal size={15} className="shrink-0 text-ink-secondary" aria-hidden="true" />
        <span className="text-[13px] font-medium text-ink">{t("computer.files.changes.title")}</span>
      </div>
      {!answer && !failed && <p role="status" className="mt-2 text-[12px] leading-5 text-ink-secondary">{t("computer.files.changes.loading")}</p>}
      {failed && <>
        <p role="alert" className="mt-2 text-[12px] leading-5 text-danger">{t("computer.files.changes.failed")}</p>
        <button type="button" onClick={() => setTries((count) => count + 1)} className="ui-button ui-button-sm mt-2 touch:min-h-10">
          {t("computer.files.changes.retry")}
        </button>
      </>}
      {answer?.state === "unknown" && <>
        <p role="alert" className="mt-2 text-[12px] leading-5 text-danger">{t("computer.files.changes.failed")}</p>
        <button type="button" onClick={() => setTries((count) => count + 1)} className="ui-button ui-button-sm mt-2 touch:min-h-10">
          {t("computer.files.changes.retry")}
        </button>
      </>}
      {answer?.state === "not-a-repo" && <>
        <p className="mt-2 text-[12px] leading-5 text-ink-secondary">{t("computer.files.changes.notRepo")}</p>
        <button type="button" onClick={askSetup} className="ui-button ui-button-sm mt-2 touch:min-h-10">
          {t("computer.files.changes.setupGit", { name: bot.name })}
        </button>
      </>}
      {answer?.state === "no-folder" && <p className="mt-2 text-[12px] leading-5 text-ink-secondary">{t("computer.files.changes.noFolder")}</p>}
      {answer?.state === "ok" && commits.length === 0 && <p className="mt-2 text-[12px] leading-5 text-ink-secondary">{t("computer.files.changes.emptyRepo", { name: bot.name })}</p>}
      {newest && <>
        <div className="mt-3">
          <div className="text-[12px] font-medium text-ink-tertiary">{t("computer.files.changes.shippedTitle")}</div>
          <p dir="auto" className="mt-1 truncate text-[13px] text-ink" title={newest.message}>{newest.message}</p>
          <p className="mt-0.5 text-[12px] tabular-nums text-ink-secondary">{totalsLine(newest)}</p>
        </div>
        <ul className="mt-3 flex flex-col gap-3">
          {commits.map((commit) => (
            <li key={commit.hash}>
              <div className="flex items-baseline gap-2">
                <span className="shrink-0 font-mono text-[12px] text-ink-tertiary">{commit.shortHash}</span>
                <span dir="auto" className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink" title={commit.message}>{commit.message}</span>
                <span className="shrink-0 text-[12px] text-ink-tertiary">{relativeTime(commit.at * 1000)}</span>
              </div>
              <ul className="mt-1 flex flex-col">
                {commit.files.slice(0, FILES_SHOWN).map((file) => (
                  <li key={file.path} className="flex min-w-0 items-baseline gap-2 px-0 py-px font-mono text-[12px]">
                    <span className="min-w-0 flex-1 truncate text-ink-secondary" title={file.path}>{file.path}</span>
                    {(file.added !== 0 || file.removed !== 0) && (
                      <span className="shrink-0 tabular-nums text-ink-tertiary">+{file.added} −{file.removed}</span>
                    )}
                  </li>
                ))}
                {commit.files.length > FILES_SHOWN && (
                  <li className="py-px text-[12px] text-ink-tertiary">{t("computer.files.changes.moreFiles", { count: commit.files.length - FILES_SHOWN })}</li>
                )}
              </ul>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-[12px] tabular-nums text-ink-secondary">{totalsLine(commit)}</span>
                <button type="button" disabled={asked.has(commit.hash)} onClick={() => askReview(commit)}
                  className="ui-button ui-button-sm ms-auto touch:min-h-10">
                  {asked.has(commit.hash) ? t("computer.files.changes.asked") : t("computer.files.changes.review")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </>}
      <p className="mt-3 text-[12px] leading-5 text-ink-tertiary">{t("computer.files.changes.localFirst")}</p>
    </section>
  );
}
