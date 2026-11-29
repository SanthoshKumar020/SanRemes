import { activeLocale } from "./i18n";
import { READY_BOTS, readyBotCopy, type ReadyBot } from "./ready-bots";
import type { ScorableFields } from "./bot-suggest";

export interface CatalogEntry {
  bot: ReadyBot;
  /** The bot's searchable words, lowercased once: name, title, description, aliases, category. The same
   * fields the gallery's old per-bot match checked, so the results do not change, only the speed. */
  haystack: string;
  /** The same words in the shape the rankers score. */
  fields: ScorableFields;
}

let cached: { locale: string; entries: CatalogEntry[]; byId: Map<string, CatalogEntry> } | null = null;

/** One pass over the catalog per locale: the gallery, the suggester and the recommender all read the
 * same lowercased text instead of each rebuilding it from the bot's words on every keystroke. */
export function catalogIndex(): CatalogEntry[] {
  const locale = activeLocale();
  if (cached && cached.locale === locale) return cached.entries;
  const entries = READY_BOTS.map((bot) => {
    const copy = readyBotCopy(bot);
    const fields: ScorableFields = {
      name: bot.name,
      title: copy.title,
      description: copy.description,
      asks: bot.tryAsking.join(" "),
      soul: bot.soul,
      aliases: bot.aliases ?? [],
      category: bot.category,
    };
    return { bot, haystack: [bot.name, copy.title, copy.description, bot.category, ...(bot.aliases ?? [])].join(" ").toLowerCase(), fields };
  });
  cached = { locale, entries, byId: new Map(entries.map((entry) => [entry.bot.id, entry] as const)) };
  return entries;
}

/** The catalog bots whose words contain the query, in catalog order. */
export function filterCatalog(query: string): ReadyBot[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...READY_BOTS];
  return catalogIndex().filter((entry) => entry.haystack.includes(needle)).map((entry) => entry.bot);
}

/** The cached rankable words for one bot, or undefined when it is not in the catalog. */
export function catalogEntry(bot: ReadyBot): CatalogEntry | undefined {
  catalogIndex();
  return cached?.byId.get(bot.id);
}
