import { useEffect, useState } from "react";
import type { InboxRow, InboxView } from "../../shared/inbox";
import type { NeedsYouItem } from "../../shared/today";
import { t } from "@/lib/i18n";
import { confirmDecision, fetchDecisionLedger, type DecisionReceipt } from "@/lib/decision-ledger";
import { decideReview, fetchReviewQueue, type ReviewItem } from "@/lib/review-queue";
import { useStore } from "@/state/store";
import { useStoreSelector } from "@/state/store-select";
import { sameJson } from "@/state/same-json";
import { markAllInboxRead, openInbox, readInboxRow, useInboxMarkingAll, useInboxReady, useInboxSupport, useInboxView } from "@/state/inbox";
import { useTeamPeople } from "@/state/team-people";
import { inboxAttentionEntries, inboxOpenThread } from "./inbox/InboxActive";
import { inboxFixes, rowsIn } from "./inbox/inbox-view";
import { useInboxActions, useInboxJump } from "./inbox/use-inbox-actions";
import { InboxRowItem } from "./inbox/InboxRow";
import { AttentionThreadRows, type AttentionThread } from "./SidebarBotActivity";
import { NeedsYouLine } from "./TeamOwner";
import { CompanyToolRequestCard } from "./company/CompanyToolRequestCard";

export interface NeedsYouPageItems {
  rows: InboxRow[];
  fixes: NeedsYouItem[];
  attention: AttentionThread[];
}

/** The page's three lists as one: the asks waiting on the person, unread first then newest, so the most urgent
 * decision is the first one shown; a team's fixes; and the conversations at work, without a conversation the fixes
 * already list. */
export function needsYouPageItems(view: InboxView | null, fixes: NeedsYouItem[], attention: readonly AttentionThread[]): NeedsYouPageItems {
  const rows = rowsIn(view, "needs-you").sort((a, b) => Number(b.unread) - Number(a.unread) || b.at - a.at);
  const fixed = new Set(fixes.map((item) => item.threadId).filter((threadId): threadId is string => threadId !== undefined));
  return { rows, fixes, attention: attention.filter((entry) => !fixed.has(entry.task.threadId)) };
}

/** The approvals, questions and fixes waiting on the person, and the conversations at work: each row shows its
 * action and context, and opens where it is answered. */
export function NeedsYouPage() {
  const { dispatch } = useStore();
  const view = useInboxView();
  const support = useInboxSupport();
  const ready = useInboxReady();
  const markingAll = useInboxMarkingAll();
  const team = useTeamPeople();
  const { run } = useInboxActions(view);
  const jump = useInboxJump();
  const [now, setNow] = useState(() => Date.now());
  const [reviews, setReviews] = useState<ReviewItem[] | null>(null);
  const [receipts, setReceipts] = useState<DecisionReceipt[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let live = true;
    void fetchReviewQueue().then(({ items }) => { if (live) setReviews(items); }).catch(() => { if (live) setReviews([]); });
    void fetchDecisionLedger().then(({ receipts: listed }) => { if (live) setReceipts(listed); }).catch(() => { if (live) setReceipts([]); });
    return () => { live = false; };
  }, []);
  const decide = (id: string, decision: "approve" | "deny") => {
    setBusy(`${decision}:${id}`);
    void decideReview(id, decision)
      .then(({ items }) => setReviews(items))
      .catch(() => {})
      .finally(() => setBusy(null));
  };
  const confirm = (id: string) => {
    setBusy(`confirm:${id}`);
    void confirmDecision(id)
      .then(({ receipts: listed }) => setReceipts(listed))
      .catch(() => {})
      .finally(() => setBusy(null));
  };
  const pendingReviews = (reviews ?? []).filter((item) => item.decision === null);
  const pendingReceipts = (receipts ?? []).filter((receipt) => receipt.status === "pending");
  const pastReceipts = (receipts ?? []).filter((receipt) => receipt.status === "confirmed").slice(0, 5);
  const entries = useStoreSelector((state) => inboxAttentionEntries(state, view), sameJson);
  const current = useStoreSelector((state) => inboxOpenThread(state), sameJson);
  const { rows, fixes, attention } = needsYouPageItems(view, inboxFixes(team?.needsYou, view), entries);
  const loading = !ready && support !== "no";
  const empty = !loading && rows.length === 0 && fixes.length === 0 && attention.length === 0 && pendingReviews.length === 0 && pendingReceipts.length === 0;
  const anyUnread = (view?.rows ?? []).some((row) => row.unread);
  const [first, ...rest] = rows;
  const open = (row: InboxRow) => {
    readInboxRow(row);
    openInbox({ reading: row.id });
  };
  return (
    <main data-needs-you-page className="min-w-0 flex-1 overflow-y-auto bg-app">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-8">
        <header className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-ink">{t("needsYou.title")}</h1>
            {anyUnread && (
              <button type="button" data-needs-you-mark-all onClick={markAllInboxRead} disabled={markingAll}
                className="mt-1 inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-1 text-[12px] text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 disabled:hover:no-underline touch:min-h-10 touch:px-2">
                {t("inbox.markAllRead")}
              </button>
            )}
          </div>
          <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.needs.subtitle")}</p>
        </header>
        {loading ? (
          <p role="status" className="text-[13px] leading-[18px] text-ink-secondary">{t("needsYouPage.loading")}</p>
        ) : empty ? (
          <div className="flex flex-col items-start gap-3">
            <p role="status" className="text-[13px] leading-[18px] text-ink-secondary">{t("needsYouPage.empty")}</p>
            <button type="button" className="ui-button touch:min-h-10" onClick={() => dispatch({ type: "showChat" })}>{t("needsYouPage.emptyAction")}</button>
          </div>
        ) : (
          <>
            {first && (
              <section aria-label={t("clarity.needs.decideFirst")}>
                <h2 className="text-[12px] font-medium leading-4 text-ink-secondary">{t("clarity.needs.decideFirst")}</h2>
                <div data-featured-decision className="mt-2 rounded-xl border border-accent/40 bg-card px-1 py-1">
                  <InboxRowItem row={first} now={now} onOpen={open} onAction={run} actionsVisible />
                  {first.workingFor && (
                    <p className="px-2.5 pb-1.5 pt-0.5 text-[12px] leading-4 text-ink-secondary">
                      {t("clarity.needs.handoff", { from: first.workingFor.name, to: first.from.name })}
                    </p>
                  )}
                </div>
              </section>
            )}
            {(rest.length > 0 || fixes.length > 0) && (
              <section aria-label={t("needsYou.title")}>
                <div role="list" aria-live="polite" data-needs-you-list className="flex flex-col gap-0.5">
                  {rest.map((row) => <InboxRowItem key={row.id} row={row} now={now} onOpen={open} onAction={run} />)}
                  {fixes.map((item) => item.kind === "tool-request"
                    ? <CompanyToolRequestCard key={`${item.kind}:${item.id}`} item={item} />
                    : <NeedsYouLine key={`${item.kind}:${item.id}`} item={item} />)}
                </div>
              </section>
            )}
            {attention.length > 0 && (
              <section aria-label={t("needsYouPage.activeThreads")}>
                <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("needsYouPage.activeThreads")}</h2>
                <div className="mt-2 flex flex-col">
                  <AttentionThreadRows entries={attention} unreadDot current={current} onJump={jump} />
                </div>
              </section>
            )}
            {pendingReviews.length > 0 && (
              <section aria-label={t("reviewQueue.title")}>
                <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("reviewQueue.title")}</h2>
                <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{t("reviewQueue.subtitle")}</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {pendingReviews.map((item) => (
                    <li key={item.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
                      <span className="block text-[13px] font-medium leading-[18px] text-ink">
                        {t(item.kind === "delegation" ? "reviewQueue.kind.delegation" : "reviewQueue.kind.toolAsk", { tool: item.tool, bot: item.botName ?? item.botId })}
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-secondary">{item.summary}</span>
                      <span className="mt-0.5 block text-[12px] leading-4 text-ink-tertiary">{item.reason}</span>
                      <span className="mt-2 flex gap-2">
                        <button type="button" onClick={() => decide(item.id, "approve")} disabled={busy !== null}
                          className="ui-button ui-button-sm ui-button-primary touch:min-h-10">
                          {busy === `approve:${item.id}` ? t("reviewQueue.approving") : t("reviewQueue.approve")}
                        </button>
                        <button type="button" onClick={() => decide(item.id, "deny")} disabled={busy !== null}
                          className="ui-button ui-button-sm touch:min-h-10">
                          {busy === `deny:${item.id}` ? t("reviewQueue.denying") : t("reviewQueue.deny")}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {pendingReceipts.length > 0 && (
              <section aria-label={t("decisionLedger.title")}>
                <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("decisionLedger.title")}</h2>
                <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{t("decisionLedger.subtitle")}</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {pendingReceipts.map((receipt) => (
                    <li key={receipt.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
                      <span className="block text-[13px] font-medium leading-[18px] text-ink">{receipt.question}</span>
                      <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-secondary">{receipt.ruling}</span>
                      <button type="button" onClick={() => confirm(receipt.id)} disabled={busy !== null}
                        className="ui-button ui-button-sm ui-button-primary mt-2 touch:min-h-10">
                        {busy === `confirm:${receipt.id}` ? t("decisionLedger.confirming") : t("decisionLedger.confirm")}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {pastReceipts.length > 0 && (
              <section aria-label={t("decisionLedger.pastTitle")}>
                <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("decisionLedger.pastTitle")}</h2>
                <ul className="mt-2 flex flex-col gap-2">
                  {pastReceipts.map((receipt) => (
                    <li key={receipt.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-2.5">
                      <span className="block truncate text-[13px] font-medium text-ink">{receipt.question}</span>
                      <span className="mt-0.5 block truncate text-[12px] text-ink-secondary">{receipt.ruling}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
