import { BUILT_IN_READY_BOT_IDS, READY_BOTS, type ReadyBot } from "./ready-bots";

export type RankReason = "apps" | "recent";

export interface RankedBot {
  bot: ReadyBot;
  score: number;
  reasons: RankReason[];
}

export interface RankSignals {
  /** The app slugs the workspace has connected. */
  configuredApps: ReadonlySet<string>;
  /** Recently viewed ready-bot ids, newest first. */
  recentIds: readonly string[];
}

export const RANKED_LIMIT = 6;

function firstPartyRank(bot: ReadyBot): number {
  return BUILT_IN_READY_BOT_IDS.has(bot.id) ? 0 : 1;
}

/** The catalog bots most worth showing first, best first: ones whose apps are already connected, then
 * ones the person recently looked at. Nothing is shown when neither signal names a bot: with no signal
 * the order would be arbitrary, and the gallery's own order stands. Equal scores rank the first-party
 * bots before the adapted templates, then by name, so a connected app surfaces the bot made for it
 * instead of whichever template sorts first alphabetically. At most two per category, so one
 * category cannot fill the row. */
export function rankCatalog({ configuredApps, recentIds }: RankSignals, limit = RANKED_LIMIT): RankedBot[] {
  const recentRank = new Map(recentIds.map((id, index) => [id, index] as const));
  const scored: RankedBot[] = [];
  for (const bot of READY_BOTS) {
    const reasons: RankReason[] = [];
    let score = 0;
    const configured = (bot.apps ?? []).filter((slug) => configuredApps.has(slug));
    if (configured.length > 0) {
      score += 4 * configured.length;
      if (configured.length === (bot.apps ?? []).length) score += 3;
      reasons.push("apps");
    }
    const recent = recentRank.get(bot.id);
    if (recent !== undefined) {
      score += Math.max(1, 10 - recent);
      reasons.push("recent");
    }
    if (score > 0) scored.push({ bot, score, reasons });
  }
  scored.sort((a, b) => b.score - a.score || firstPartyRank(a.bot) - firstPartyRank(b.bot) || a.bot.name.localeCompare(b.bot.name));
  const perCategory = new Map<string, number>();
  const picked: RankedBot[] = [];
  for (const entry of scored) {
    const count = perCategory.get(entry.bot.category) ?? 0;
    if (count >= 2) continue;
    perCategory.set(entry.bot.category, count + 1);
    picked.push(entry);
    if (picked.length >= limit) break;
  }
  return picked;
}
