import { formatUsd } from "./usage";
import { t } from "./i18n";
import type { FeedFilter, FeedItem } from "./activity-feed";

export type ReviewRange = "day" | "week";

export interface ReviewLine {
  id: string;
  text: string;
  /** The feed filter this line opens, or the Settings section it opens. */
  filter?: FeedFilter;
  settings?: "activity" | "ai-models";
}

export interface ReviewSummary {
  range: ReviewRange;
  from: number;
  to: number;
  lines: ReviewLine[];
  /** True when the summary covers nothing at all. */
  empty: boolean;
  /** True when the admin log failed to load, so decisions and changes are not counted. */
  partial: boolean;
}

export interface ReviewSpend {
  /** The ledger's total for the window, in USD. Null when the ledger reports no cost. */
  usd: number | null;
  loaded: boolean;
}

function windowStart(range: ReviewRange, now: number): number {
  if (range === "week") return now - 7 * 24 * 60 * 60_000;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return start.getTime();
}

/** The day's or week's work in plain words, counted only from the feed's own
 * lines and the usage ledger's spend: every number opens the lines behind it.
 * Needs-you lines count as open now, whatever window they arrived in. */
export function buildReview(
  items: readonly FeedItem[],
  range: ReviewRange,
  now = Date.now(),
  spend: ReviewSpend = { usd: null, loaded: false },
  adminLoaded = true,
): ReviewSummary {
  const from = windowStart(range, now);
  const inWindow = items.filter((item) => item.kind === "needs" || (item.at >= from && item.at <= now));
  const count = (kind: FeedItem["kind"]) => inWindow.filter((item) => item.kind === kind).length;
  const done = count("done");
  const failed = count("failed");
  const results = count("result");
  const needs = count("needs");
  const approved = inWindow.filter((item) => item.decision === "approved").length;
  const declined = inWindow.filter((item) => item.decision === "declined").length;
  const otherDecisions = inWindow.filter((item) => item.kind === "decision" && item.decision === "other").length;
  const changes = count("change");
  const lines: ReviewLine[] = [];
  if (done > 0) {
    const byBot = new Map<string, number>();
    for (const item of inWindow) {
      if (item.kind === "done" && item.botName) byBot.set(item.botName, (byBot.get(item.botName) ?? 0) + 1);
    }
    const top = [...byBot.entries()].sort((a, b) => b[1] - a[1])[0];
    lines.push(top && top[1] >= 2
      ? { id: "done", text: t("review.finishedTop", { count: String(done), bot: top[0] }), filter: "done" }
      : { id: "done", text: t("review.finished", { count: String(done) }), filter: "done" });
  }
  if (results > 0) lines.push({ id: "results", text: t("review.results", { count: String(results) }), filter: "results" });
  if (failed > 0) lines.push({ id: "failed", text: t("review.failed", { count: String(failed) }), filter: "done" });
  if (needs > 0) lines.push({ id: "needs", text: t("review.needs", { count: String(needs) }), filter: "needs" });
  if (approved > 0 || declined > 0) {
    lines.push({ id: "decisions", text: t("review.decisions", { approved: String(approved), declined: String(declined) }), filter: "decisions" });
  } else if (otherDecisions > 0) {
    lines.push({ id: "decisions", text: t("review.decisionsOther", { count: String(otherDecisions) }), filter: "decisions" });
  }
  if (changes > 0) lines.push({ id: "changes", text: t("review.changes", { count: String(changes) }), filter: "decisions" });
  if (spend.loaded && spend.usd !== null && spend.usd > 0) {
    lines.push({ id: "spend", text: t("review.spent", { amount: formatUsd(spend.usd) }), settings: "ai-models" });
  } else if (spend.loaded && spend.usd !== null) {
    lines.push({ id: "spend", text: t("review.noSpend"), settings: "ai-models" });
  }
  if (lines.length === 0) lines.push({ id: "empty", text: t("review.empty") });
  return { range, from, to: now, lines, empty: lines.length === 1 && lines[0]?.id === "empty", partial: !adminLoaded };
}
