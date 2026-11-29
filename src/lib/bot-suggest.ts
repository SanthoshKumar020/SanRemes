import { READY_BOTS, type ReadyBot } from "./ready-bots";
import { catalogEntry } from "./catalog-search";

export interface BotSuggestion {
  bot: ReadyBot;
  score: number;
  terms: string[];
}

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "to", "of", "in", "on", "for", "with", "from", "by", "at", "as", "if", "so",
  "is", "are", "was", "were", "be", "been", "i", "me", "my", "we", "our", "you", "your", "it", "its", "this",
  "that", "these", "those", "there", "here", "what", "when", "how", "can", "could", "should", "would", "do",
  "does", "did", "have", "has", "had", "will", "just", "get", "make", "want", "need", "needs", "help",
  "please", "into", "over", "under", "about", "than", "then", "them", "they", "he", "she", "his", "her",
  "up", "out", "all", "any", "some", "one", "two", "also", "more", "most", "much", "many", "very",
]);

export function matchTerms(query: string): string[] {
  const terms: string[] = [];
  for (const word of query.toLowerCase().split(/[^a-z0-9]+/)) {
    if (word.length >= 3 && !STOPWORDS.has(word) && !terms.includes(word)) terms.push(word);
  }
  return terms;
}

export interface ScorableFields {
  name: string;
  title: string;
  description: string;
  asks: string;
  soul: string;
  aliases: string[];
  category: string;
}

/** Scores one candidate's text against the query terms. `weight` lets a caller favour distinctive terms:
 * a term few candidates mention counts more than one every candidate mentions. */
export function scoreFields(
  fields: ScorableFields,
  terms: string[],
  phrase: string,
  weight: (term: string) => number = () => 1,
): { score: number; terms: string[] } {
  const name = fields.name.toLowerCase();
  const title = fields.title.toLowerCase();
  const description = fields.description.toLowerCase();
  const asks = fields.asks.toLowerCase();
  const soul = fields.soul.toLowerCase();
  const aliases = fields.aliases.map((alias) => alias.toLowerCase());
  const matched: string[] = [];
  let score = 0;
  let soulHits = 0;
  for (const term of terms) {
    const w = weight(term);
    let hit = false;
    if (name.includes(term)) { score += 12 * w; hit = true; }
    if (aliases.some((alias) => alias.includes(term))) { score += 10 * w; hit = true; }
    if (title.includes(term)) { score += 8 * w; hit = true; }
    if (description.includes(term)) { score += 5 * w; hit = true; }
    if (asks.includes(term)) { score += 4 * w; hit = true; }
    if (fields.category === term) { score += 4 * w; hit = true; }
    if (soul.includes(term) && soulHits < 5) { score += 1 * w; soulHits += 1; hit = true; }
    if (hit) matched.push(term);
  }
  if (terms.length > 1) {
    if (name.includes(phrase)) score += 10;
    else if (description.includes(phrase)) score += 6;
  }
  return { score, terms: matched };
}

function scoreBot(bot: ReadyBot, terms: string[], phrase: string): { score: number; terms: string[] } {
  return scoreFields(catalogEntry(bot)?.fields ?? {
    name: bot.name, title: bot.title, description: bot.description, asks: bot.tryAsking.join(" "),
    soul: bot.soul, aliases: bot.aliases ?? [], category: bot.category,
  }, terms, phrase);
}

/** The closest ready-made bots for a task described in plain words, ranked by how much of the description
 * each bot's name, title, description, examples and instructions cover. Local text matching only. */
export function suggestBots(query: string, limit = 5): BotSuggestion[] {
  const terms = matchTerms(query);
  if (terms.length === 0) return [];
  const phrase = query.trim().toLowerCase();
  const scored = READY_BOTS.map((bot) => ({ bot, ...scoreBot(bot, terms, phrase) })).filter((entry) => entry.score > 0);
  scored.sort((a, b) => b.score - a.score || a.bot.name.localeCompare(b.bot.name));
  return scored.slice(0, limit);
}
