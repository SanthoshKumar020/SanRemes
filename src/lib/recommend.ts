import { matchTerms, scoreFields, type ScorableFields } from "./bot-suggest";
import { catalogEntry } from "./catalog-search";
import { READY_BOTS, readyBotCopy, type ReadyBot } from "./ready-bots";
import type { SystemRecord } from "./systems";

export type RecommendationKind = "bot" | "system";

export interface Recommendation {
  kind: RecommendationKind;
  id: string;
  name: string;
  /** What the person gets, in the bot's or team's own words. */
  outcome: string;
  score: number;
  terms: string[];
}

/** A match only counts when it is more than a passing mention in a bot's instructions. */
export const RECOMMEND_MIN_SCORE = 5;

/** Words people use for a team that its name and description do not say. A hit here counts like an alias:
 * the team is what the person meant, even when they never used its name. */
const SYSTEM_KEYWORDS: Record<string, string[]> = {
  "system-personal-finance": ["spending", "spend", "money", "expenses", "expense", "savings", "save", "bills", "invest"],
  "system-engineering-team": ["feature", "ship", "release", "build", "software", "app", "sprint", "code"],
  "system-code-review": ["pull", "request", "security", "correctness", "bugs"],
  "system-100x-marketing": ["launch", "marketing", "growth", "ads", "audience"],
  "system-seo-growth": ["search", "ranking", "traffic", "keywords", "google"],
  "system-game-dev-team": ["godot", "unity", "sprite"],
  "system-tamil-reel-script": ["reel", "script", "video", "short"],
  "system-local-video": ["mp4", "captions", "slideshow", "explainer", "title card"],
  "system-job-application": ["apply", "application", "cover"],
  "system-interview-prep": ["interview", "prepare", "mock", "questions", "databricks"],
  "system-freelance-proposal": ["client", "quote", "project"],
  "system-workflow-loop": ["workflow", "process"],
  "system-reddit-lead-miner": ["leads", "prospect"],
  "system-competitor-watch": ["rival", "intel"],
  "system-inbox-follow-up": ["inbox", "email", "reply"],
};

function searchableText(fields: string[]): string {
  return fields.join(" ").toLowerCase();
}

/** How much a term counts: a word few candidates mention (spending) says more about what the person wants
 * than a word almost every candidate mentions (review), so the former outranks the latter. */
function termWeights(documents: string[]): (term: string) => number {
  return (term: string) => {
    const found = documents.filter((document) => document.includes(term)).length;
    if (found <= 5) return 3;
    if (found <= 20) return 2;
    return 1;
  };
}

function botFields(bot: ReadyBot): { fields: ScorableFields; document: string } {
  const entry = catalogEntry(bot);
  if (entry) return { fields: entry.fields, document: `${entry.fields.name} ${entry.fields.title} ${entry.fields.description} ${entry.fields.asks} ${entry.fields.soul} ${(entry.fields.aliases ?? []).join(" ")}`.toLowerCase() };
  const copy = readyBotCopy(bot);
  const fields = {
    name: bot.name,
    title: copy.title,
    description: copy.description,
    asks: bot.tryAsking.join(" "),
    soul: bot.soul,
    aliases: bot.aliases ?? [],
    category: bot.category,
  };
  return { fields, document: searchableText([bot.name, copy.title, copy.description, fields.asks, bot.soul, ...(bot.aliases ?? [])]) };
}

function systemFields(system: SystemRecord): { fields: ScorableFields; document: string } {
  const keywords = SYSTEM_KEYWORDS[system.id] ?? [];
  const fields = {
    name: system.name,
    title: "",
    description: system.description,
    asks: "",
    soul: "",
    aliases: keywords,
    category: "",
  };
  return { fields, document: searchableText([system.name, system.description, ...keywords]) };
}

/** The closest bots and teams for a job described in plain words, best first, at most three.
 * Local text matching only: a weak match returns nothing, so the page can ask for clearer words instead of guessing. */
export function recommend(query: string, systems: readonly SystemRecord[], limit = 3): Recommendation[] {
  const terms = matchTerms(query);
  if (terms.length === 0) return [];
  const phrase = query.trim().toLowerCase();
  const bots = READY_BOTS.map((bot) => ({ bot, ...botFields(bot) }));
  const teams = systems.map((system) => ({ system, ...systemFields(system) }));
  const unweighted = termWeights([...bots.map((entry) => entry.document), ...teams.map((entry) => entry.document)]);
  const weights = new Map(terms.map((term) => [term, unweighted(term)] as const));
  const weight = (term: string) => weights.get(term) ?? 1;
  const scored: Recommendation[] = [
    ...bots.map(({ bot, fields }) => {
      const { score, terms: matched } = scoreFields(fields, terms, phrase, weight);
      return { kind: "bot" as const, id: bot.id, name: bot.name, outcome: readyBotCopy(bot).description, score, terms: matched };
    }),
    ...teams.map(({ system, fields }) => {
      const { score, terms: matched } = scoreFields(fields, terms, phrase, weight);
      return { kind: "system" as const, id: system.id, name: system.name, outcome: system.description, score, terms: matched };
    }),
  ].filter((entry) => entry.score >= RECOMMEND_MIN_SCORE);
  /** A match on a word few candidates mention outranks a bigger score built only from words every candidate
   * mentions: "review my spending" is about spending, not about review. */
  const distinctive = (entry: Recommendation) => entry.terms.filter((term) => weight(term) === 3).length;
  scored.sort((a, b) => distinctive(b) - distinctive(a) || b.score - a.score || a.name.localeCompare(b.name));
  return scored.slice(0, limit);
}
