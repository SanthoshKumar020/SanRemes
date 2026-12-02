import autoPickCatalog from "./auto-pick-catalog.json" with { type: "json" };
import { conversationAttachments } from "./conversation-attachments.ts";
import { workOrigin } from "./peer-provenance.ts";
import type { Message } from "./store.ts";

/** A bot the router can pick: an installed bot, or a ready-made template not installed yet. */
export interface AutoPickCandidate {
  id: string;
  name: string;
  title: string;
  description: string;
  soul: string;
  tryAsking: readonly string[];
  category: string;
  installed: boolean;
}

export interface AutoPickAttachment {
  name: string;
  kind: "file" | "image";
}

export interface AutoPickResult {
  candidate: AutoPickCandidate;
  score: number;
  margin: number;
  confidence: number;
  explicit: boolean;
  reasons: string[];
}

/** A pick needs at least this score, and at least this lead over the best bot of a different kind, before the router acts on it.
 * Plain-text code questions score 28–32 — a file or fenced block pays more, but a question is still a question — while
 * vague requests top out near 15, so the bar sits between the two clusters. */
export const AUTO_PICK_MIN_SCORE = 28;
export const AUTO_PICK_MIN_MARGIN = 8;

export type AutoPickFamily = "data-pipeline" | "data" | "dev" | "design" | "write" | "other";

const TABLE_EXTS = new Set(["csv", "tsv", "xls", "xlsx", "parquet", "feather"]);
const CODE_EXTS = new Set(["py", "js", "ts", "tsx", "jsx", "mjs", "cjs", "go", "rs", "java", "rb", "php", "cs", "cpp", "c", "h", "sh", "bash", "sql", "json", "yaml", "yml", "toml", "html", "css", "scss", "swift", "kt", "lua", "pl", "r"]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif", "heic"]);
const DOC_EXTS = new Set(["pdf", "doc", "docx", "md", "txt", "odt", "rtf", "ppt", "pptx"]);

const STOPWORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "into", "your", "yours", "our", "ours", "you", "please",
  "can", "could", "would", "should", "will", "shall", "may", "might", "have", "has", "had", "are", "were", "been",
  "being", "what", "when", "where", "which", "who", "whom", "whose", "how", "why", "not", "but", "then", "than",
  "also", "just", "about", "over", "under", "after", "before", "between", "through", "during", "each", "every",
  "some", "any", "all", "both", "more", "most", "other", "same", "such", "only", "own", "its", "his", "her",
  "their", "them", "they", "he", "she", "it", "or", "of", "in", "on", "at", "to", "by", "a", "an",
  "is", "am", "was", "do", "does", "did", "done", "make", "get", "let", "use", "using", "used", "one", "two",
]);

const DATA_VERBS = ["transform", "clean", "dedup", "deduplicate", "merge", "split", "aggregate", "pivot", "convert", "reshape", "normalize", "enrich", "validate", "profile"];
const DEV_VERBS = ["fix", "debug", "refactor", "test", "build", "deploy", "review", "explain"];
const DESIGN_VERBS = ["redesign", "design", "mockup", "banner", "thumbnail", "illustration", "logo"];
const CODE_MARKERS = ["error", "crash", "bug", "exception", "traceback", "function", "script", "python", "typescript", "javascript", "import", "stack", "typeerror", "null", "undefined", "failing", "fails", "code", "sql", "query"];
const CODE_MARKER_STEMS = [...new Set(CODE_MARKERS.map(stem))];

/** Words that mark a bot as belonging to one vertical: a geospatial bot, a sales bot, a loans bot. A request that names no
 * vertical does not go to a vertical bot. */
const NARROW_VERTICALS = [
  "geospatial", "spatial", "gis", "sales", "crm", "loan", "mortgage", "legal", "medical", "clinical", "healthcare",
  "tax", "insurance", "finance", "budget", "forecast", "accounting", "payroll", "ecommerce", "retail", "hospitality",
  "real estate", "recruitment", "manufacturing", "logistics", "automotive", "energy", "telecom", "gaming", "education",
  "government", "marketing",
];

const SUPPRESS_PATTERNS = [
  /you do it/i,
  /do it yourself/i,
  /don'?t (hand|delegate|pass|route) (this|that|it) off/i,
  /no hand-?off/i,
  /answer yourself/i,
  /you answer/i,
  /handle it yourself/i,
];

/** A question's opening words: "can you", "how would you", "why does it". */
const QUESTION_OPENERS = /^(can|could|would|should|will|shall|may|might|do|does|did|is|are|was|were|how|why|what|when|where|who|whom|whose|which)\b/i;

/** A suppress phrase only counts as a direct command: "Can you answer why my script crashes" asks a
 * question, it does not tell the Chief to keep the work — and "How would you do it?" is a question about
 * the method, not an order to do it. Each sentence is judged on its own, so a question followed by
 * "Fix this error" still routes. */
function suppressesRouting(text: string): boolean {
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    if (trimmed.endsWith("?") || QUESTION_OPENERS.test(trimmed)) continue;
    if (SUPPRESS_PATTERNS.some((pattern) => pattern.test(trimmed))) return true;
  }
  return false;
}

/** The platform words that mark a data bot; the rest of the data words mark a data-adjacent bot. */
const PLATFORM_MARKERS = ["pipeline", "lakehouse", "etl", "elt", "databricks", "pyspark", "delta", "airflow", "warehouse", "medallion"];
const DATA_WORDS = ["analytics", "dataset", "spreadsheet", "sql", "csv", "parquet", "schema", "table", "transform", "data", "dashboard"];
const DATA_MARKERS = [...PLATFORM_MARKERS, ...DATA_WORDS];
const DEV_MARKERS = ["developer", "code", "coding", "programmer", "programming", "debug", "software", "frontend", "backend", "api", "architect", "script", "typescript", "react", "python", "devops", "engineer", "test", "git", "app", "web", "javascript", "java"];
const DESIGN_MARKERS = ["design", "image", "visual", "art", "brand", "logo", "illustration", "graphic", "photo", "ui", "ux", "video", "creative"];
const WRITE_MARKERS = ["writ", "research", "document", "legal", "proofread", "edit", "draft", "note", "copy", "content"];

function markerCount(text: string, markers: readonly string[]): number {
  const present = new Set(tokens(text));
  let count = 0;
  for (const marker of markers) if (present.has(stem(marker))) count += 1;
  return count;
}

/** 0 = the bot's role says nothing about this craft; 1 = a word or two; 2 = the bot is built for it. */
function markerTier(roleText: string, markers: readonly string[]): 0 | 1 | 2 {
  const count = markerCount(roleText, markers);
  return count >= 2 ? 2 : count >= 1 ? 1 : 0;
}

/** The most specific family a bot belongs to, from its name, title and description — never its soul, which is long enough
 * to mention every craft in passing. */
export function primaryFamily(candidate: AutoPickCandidate): AutoPickFamily {
  const role = roleText(candidate);
  if (markerCount(role, PLATFORM_MARKERS) >= 1 && markerCount(role, DATA_WORDS) >= 1) return "data-pipeline";
  if (markerTier(role, DEV_MARKERS) >= 1) return "dev";
  if (markerTier(role, DESIGN_MARKERS) >= 1 || candidate.category === "design") return "design";
  if (markerTier(role, WRITE_MARKERS) >= 1 || candidate.category === "writing") return "write";
  if (markerTier(role, DATA_MARKERS) >= 1) return "data";
  return "other";
}

function roleText(candidate: AutoPickCandidate): string {
  return `${candidate.name} ${candidate.title} ${candidate.description}`;
}

function stem(word: string): string {
  if (word.length > 6 && word.endsWith("ations")) return word.slice(0, -6);
  if (word.length > 5 && word.endsWith("ation")) return word.slice(0, -5);
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) {
    const cut = word.slice(0, -2);
    return cut.length > 4 && cut.endsWith("s") ? cut.slice(0, -1) : cut;
  }
  if (word.length > 4 && word.endsWith("es")) {
    const cut = word.slice(0, -2);
    if (cut.endsWith("ss") || cut.endsWith("x") || cut.endsWith("z") || cut.endsWith("ch") || cut.endsWith("sh")) return cut;
  }
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** The same request and role texts are tokenized once per candidate per vertical word; the cache keeps one
 * tokenization per distinct text, oldest out first. */
export const TOKEN_CACHE_MAX_ENTRIES = 4096;
const tokenCache = new Map<string, string[]>();
let tokenComputations = 0;

function tokens(text: string): string[] {
  const cached = tokenCache.get(text);
  if (cached) return cached;
  tokenComputations += 1;
  const found: string[] = [];
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (raw.length < 3 || STOPWORDS.has(raw)) continue;
    found.push(stem(raw));
  }
  if (tokenCache.size >= TOKEN_CACHE_MAX_ENTRIES) tokenCache.delete(tokenCache.keys().next().value!);
  tokenCache.set(text, found);
  return found;
}

/** How many distinct texts were actually tokenized, and how many are cached. */
export function tokenCacheStats(): { computed: number; entries: number } {
  return { computed: tokenComputations, entries: tokenCache.size };
}

function tokenSet(text: string): Set<string> {
  return new Set(tokens(text));
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function kindOf(name: string): AutoPickAttachment["kind"] {
  return IMAGE_EXTS.has(extensionOf(name)) ? "image" : "file";
}

interface IndexedCandidate {
  candidate: AutoPickCandidate;
  family: AutoPickFamily;
  platformTier: 0 | 1 | 2;
  dataTier: 0 | 1 | 2;
  devTier: 0 | 1 | 2;
  designTier: 0 | 1 | 2;
  writeTier: 0 | 1 | 2;
  allTokens: Set<string>;
  nameTokens: Set<string>;
  titleTokens: Set<string>;
  descriptionTokens: Set<string>;
  tryTokens: Set<string>;
  soulTokens: Set<string>;
}

function indexCandidate(candidate: AutoPickCandidate): IndexedCandidate {
  const role = roleText(candidate);
  const allTokens = new Set([...tokenSet(candidate.name), ...tokenSet(candidate.title), ...tokenSet(candidate.description), ...tokenSet(candidate.tryAsking.join(" ")), ...tokenSet(candidate.soul)]);
  return {
    candidate,
    family: primaryFamily(candidate),
    platformTier: markerTier(role, PLATFORM_MARKERS),
    dataTier: markerTier(role, DATA_MARKERS),
    devTier: markerTier(role, DEV_MARKERS),
    designTier: markerTier(role, DESIGN_MARKERS),
    writeTier: markerTier(role, WRITE_MARKERS),
    allTokens,
    nameTokens: tokenSet(candidate.name),
    titleTokens: tokenSet(candidate.title),
    descriptionTokens: tokenSet(candidate.description),
    tryTokens: tokenSet(candidate.tryAsking.join(" ")),
    soulTokens: tokenSet(candidate.soul),
  };
}

let templateIndex: IndexedCandidate[] | null = null;

function templateCandidates(): IndexedCandidate[] {
  if (!templateIndex) templateIndex = autoPickCatalog.map((bot) => indexCandidate(readyBotCandidate(bot)));
  return templateIndex;
}

export interface ReadyBotInput {
  id: string;
  category: string;
  name: string;
  title: string;
  description: string;
  soul: string;
  tryAsking: readonly string[];
}

export function readyBotCandidate(bot: ReadyBotInput): AutoPickCandidate {
  return {
    id: bot.id,
    name: bot.name,
    title: bot.title,
    description: bot.description,
    soul: bot.soul,
    tryAsking: bot.tryAsking,
    category: bot.category,
    installed: false,
  };
}

export interface InstalledBotInput {
  id: string;
  name: string;
  title?: string | null;
  description?: string | null;
  soul?: string | null;
  section?: string | null;
  chiefOfStaff?: boolean;
}

export function installedBotCandidates(bots: readonly InstalledBotInput[]): IndexedCandidate[] {
  return bots
    .filter((bot) => !bot.chiefOfStaff)
    .map((bot) => indexCandidate({
      id: bot.id,
      name: bot.name,
      title: bot.title ?? "",
      description: bot.description ?? "",
      soul: bot.soul ?? "",
      tryAsking: [],
      category: bot.section ?? "",
      installed: true,
    }));
}

/** A table file is a pipeline bot's job first: platform words pay most, data-adjacent words pay less. */
function scoreAttachment(attachment: AutoPickAttachment, indexed: IndexedCandidate): number {
  const ext = extensionOf(attachment.name);
  if (TABLE_EXTS.has(ext)) {
    if (indexed.platformTier === 2) return 40;
    if (indexed.platformTier === 1) return 25;
    if (indexed.dataTier === 2) return 20;
    if (indexed.dataTier === 1) return 10;
    return 0;
  }
  if (CODE_EXTS.has(ext)) return [0, 10, 30][indexed.devTier];
  if (attachment.kind === "image") return [0, 10, 30][indexed.designTier];
  if (DOC_EXTS.has(ext)) return [0, 8, 15][indexed.writeTier];
  return 0;
}

function verbInTokens(verb: string, allTokens: Set<string>): boolean {
  const stemmed = stem(verb);
  if (allTokens.has(stemmed)) return true;
  if (stemmed.length < 6) return false;
  for (const token of allTokens) {
    if (token.length < 6) continue;
    if (token.endsWith(stemmed) || stemmed.endsWith(token)) return true;
  }
  return false;
}

/** A verb only counts when the bot's own words cover it: "transform" pays a data bot that transforms, not one that merely holds data. */
function scoreVerbs(requestTokens: Set<string>, hasTable: boolean, indexed: IndexedCandidate): { score: number; kind: "data" | "dev" | "design" | null } {
  const data = DATA_VERBS.some((verb) => requestTokens.has(stem(verb)) && verbInTokens(verb, indexed.allTokens))
    ? hasTable
      ? [0, 5, 15][indexed.platformTier] || [0, 2, 4][indexed.dataTier]
      : [0, 3, 8][indexed.platformTier] || [0, 1, 2][indexed.dataTier]
    : 0;
  const dev = indexed.devTier > 0 && DEV_VERBS.some((verb) => requestTokens.has(stem(verb)) && verbInTokens(verb, indexed.allTokens)) ? [0, 5, 10][indexed.devTier] : 0;
  const design = indexed.designTier > 0 && DESIGN_VERBS.some((verb) => requestTokens.has(stem(verb)) && verbInTokens(verb, indexed.allTokens)) ? [0, 5, 10][indexed.designTier] : 0;
  if (data > 0) return { score: data, kind: "data" };
  if (dev > 0) return { score: dev, kind: "dev" };
  if (design > 0) return { score: design, kind: "design" };
  return { score: 0, kind: null };
}

function scoreCodeText(text: string, requestTokens: Set<string>, indexed: IndexedCandidate): number {
  if (indexed.devTier === 0) return 0;
  if (!CODE_MARKER_STEMS.some((marker) => indexed.allTokens.has(marker))) return 0;
  const markers = CODE_MARKER_STEMS.filter((marker) => requestTokens.has(marker)).length;
  const fenced = /```/.test(text) || /(?:^|\n)\s{4}\S/.test(text);
  if (fenced || markers >= 2) return indexed.devTier === 2 ? 25 : 12;
  if (markers === 1) return indexed.devTier === 2 ? 12 : 6;
  return 0;
}

/** True when the bot belongs to one vertical and the request names none: its file-driven signals do not apply, only its words do. */
function narrowGated(requestText: string, indexed: IndexedCandidate): boolean {
  const lower = requestText.toLowerCase();
  const requestNamesVertical = NARROW_VERTICALS.some((word) => word.includes(" ") ? lower.includes(word) : new Set(tokens(requestText)).has(stem(word)));
  if (requestNamesVertical) return false;
  const role = roleText(indexed.candidate).toLowerCase();
  return NARROW_VERTICALS.some((word) => word.includes(" ") ? role.includes(word) : new Set(tokens(role)).has(stem(word)));
}

function scoreKeywords(requestTokens: Set<string>, indexed: IndexedCandidate): { score: number; matched: string[] } {
  let score = 0;
  const matched: string[] = [];
  const take = (fieldTokens: Set<string>, weight: number) => {
    for (const token of requestTokens) {
      if (!fieldTokens.has(token)) continue;
      score += weight;
      if (!matched.includes(token)) matched.push(token);
    }
  };
  take(indexed.nameTokens, 6);
  take(indexed.titleTokens, 4);
  take(indexed.descriptionTokens, 2);
  take(indexed.tryTokens, 2);
  let soulScore = 0;
  for (const token of requestTokens) {
    if (!indexed.soulTokens.has(token)) continue;
    soulScore += 1;
    if (!matched.includes(token)) matched.push(token);
  }
  score += Math.min(8, soulScore);
  return { score, matched };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A bot the person named: a multi-word name counts on its own; a one-word name needs a bot-ish phrase around it, so a
 * request to "review my code" does not pick the bot called Review. */
function explicitMention(text: string, indexed: readonly IndexedCandidate[]): IndexedCandidate[] {
  return indexed.filter(({ candidate }) => {
    const name = escapeRegExp(candidate.name.toLowerCase());
    if (candidate.name.trim().includes(" ")) return new RegExp(`\\b${name}\\b`, "i").test(text);
    return new RegExp(`@${name}\\b|\\bthe ${name} bot\\b|\\bask ${name}\\b|\\buse ${name}\\b|\\b${name} bot\\b`, "i").test(text);
  });
}

/** Score every candidate against the request text and its attachments. Returns null when no pick clears the bar. */
export function scoreAutoPick(
  text: string,
  attachments: readonly AutoPickAttachment[],
  candidates: readonly AutoPickCandidate[],
): AutoPickResult | null {
  return scoreIndexed(text, attachments, candidates.map(indexCandidate));
}

export interface AutoPickRanking {
  candidate: AutoPickCandidate;
  score: number;
  reasons: string[];
}

/** The full ranking, best first. */
export function rankAutoPick(
  text: string,
  attachments: readonly AutoPickAttachment[],
  candidates: readonly AutoPickCandidate[],
): AutoPickRanking[] {
  return rankIndexed(text, attachments, candidates.map(indexCandidate)).map(({ entry, score, reasons }) => ({ candidate: entry.candidate, score, reasons }));
}

function rankIndexed(
  text: string,
  attachments: readonly AutoPickAttachment[],
  indexed: readonly IndexedCandidate[],
): { entry: IndexedCandidate; score: number; reasons: string[] }[] {
  const requestTokens = new Set([
    ...tokens(text),
    ...attachments.flatMap((attachment) => tokens(attachment.name.replace(/\.[^.]+$/, ""))),
    ...attachments.map((attachment) => extensionOf(attachment.name)),
  ]);
  const hasTable = attachments.some((attachment) => TABLE_EXTS.has(extensionOf(attachment.name)));
  const mentioned = explicitMention(text, indexed);
  const scored = indexed.map((entry) => {
    let score = 0;
    const reasons: string[] = [];
    const gated = narrowGated(text, entry);
    if (!gated) {
      for (const attachment of attachments) {
        const bump = scoreAttachment(attachment, entry);
        if (bump > 0) {
          score += bump;
          reasons.push(`${attachment.name} attached`);
        }
      }
      const verbs = scoreVerbs(requestTokens, hasTable, entry);
      if (verbs.score > 0) {
        score += verbs.score;
        reasons.push(verbs.kind === "data" ? "the request asks to transform data" : verbs.kind === "dev" ? "the request asks to fix code" : "the request asks for design work");
      }
      const codeBump = scoreCodeText(text, requestTokens, entry);
      if (codeBump > 0) {
        score += codeBump;
        reasons.push("the request includes code");
      }
    }
    const keywords = scoreKeywords(requestTokens, entry);
    score += keywords.score;
    if (keywords.matched.length > 0) reasons.push(`matches ${keywords.matched.slice(0, 2).map((token) => `'${token}'`).join(", ")}`);
    if (mentioned.includes(entry)) score += 100;
    return { entry, score, reasons };
  });
  scored.sort((a, b) => b.score - a.score || (a.entry.candidate.installed === b.entry.candidate.installed ? a.entry.candidate.id.localeCompare(b.entry.candidate.id) : a.entry.candidate.installed ? -1 : 1));
  return scored;
}

function scoreIndexed(
  text: string,
  attachments: readonly AutoPickAttachment[],
  indexed: readonly IndexedCandidate[],
): AutoPickResult | null {
  if (suppressesRouting(text)) return null;
  const mentioned = explicitMention(text, indexed);
  if (mentioned.length === 1) {
    const pick = mentioned[0];
    return {
      candidate: pick.candidate,
      score: 100,
      margin: 100,
      confidence: 0.99,
      explicit: true,
      reasons: [`you named the ${pick.candidate.name} bot`],
    };
  }

  const scored = rankIndexed(text, attachments, indexed);
  const top = scored[0];
  if (!top || top.score < AUTO_PICK_MIN_SCORE) return null;
  // The margin is measured against the best bot of a different kind: two dev bots a point apart are the same pick, but
  // a data bot and a reporting bot a point apart are not — the router must know what kind of work this is.
  const competitor = scored.find((item) => item.entry.family !== top.entry.family);
  const margin = top.score - (competitor?.score ?? 0);
  if (margin < AUTO_PICK_MIN_MARGIN) return null;
  return {
    candidate: top.entry.candidate,
    score: top.score,
    margin,
    confidence: top.score >= 70 ? 0.95 : top.score >= 50 ? 0.85 : 0.7,
    explicit: false,
    reasons: top.reasons.slice(0, 3),
  };
}

/** The one line the person sees in the chat when a bot is picked for them. */
export function autoPickLine(result: AutoPickResult): string {
  return `Routing to ${result.candidate.name} — ${result.reasons.join("; ")}.`;
}

/** The instruction added to the Chief's prompt when a bot is picked: hand the request over, through the existing delegation path. */
export function autoPickNote(result: AutoPickResult, attachedNames: readonly string[]): string {
  const candidate = result.candidate;
  const target = candidate.installed
    ? `hand it over to the ${candidate.name} bot (id ${candidate.id})`
    : `create the ${candidate.name} bot first with create_bot from the ready-made "${candidate.name}" template (template id ${candidate.id}), then hand it over to the new bot's id`;
  const lines = [
    `Auto-pick: this request already matches the ${candidate.name} bot — hand it over with coordinate_bots instead of doing it yourself.`,
    `- Why: ${result.reasons.join("; ")}.`,
    `- Bot: ${candidate.name}${candidate.installed ? ` (id ${candidate.id}, already installed)` : ` (ready-made template ${candidate.id}; not installed yet)`} — ${target}.`,
    ...(candidate.installed ? [] : [`- Its soul, for the creation call: ${candidate.soul}`]),
    ...(attachedNames.length > 0 ? [`- Attached: ${attachedNames.join(", ")} — pass these files with the hand-off.`] : []),
    `- Hand it over with coordinate_bots: bot_ids [${candidate.installed ? `"${candidate.id}"` : "the new bot's id"}], message = the person's request below, thread "standing", reply "resume", files = the attached files. Then end your turn; you resume when their result returns.`,
    `- If this match is plainly wrong for the request, say so in one line and do the work yourself instead of handing over.`,
  ];
  return lines.join("\n");
}

/** The pick as the chat shows it: the bot's name, why it matched, and whether it already exists (`botId`)
 * or is a ready-made template to create (`templateId`). */
export function autoPickMark(result: AutoPickResult): NonNullable<Message["autoPick"]> {
  const candidate = result.candidate;
  return {
    name: candidate.name,
    reasons: [...result.reasons],
    ...(candidate.installed ? { botId: candidate.id } : { templateId: candidate.id }),
  };
}

/** The instruction added to the Chief's prompt when the request is written in a language the keyword router cannot read: the Chief decides which bot fits it, or handles it directly. */
export function autoPickLanguageNote(): string {
  return "Auto-pick: this request is written in a language the keyword router cannot read — decide yourself which bot fits it, or handle it directly.";
}

function hasNonLatinLetter(text: string): boolean {
  for (const char of text) {
    if (/\p{L}/u.test(char) && !/\p{Script=Latin}/u.test(char)) return true;
  }
  return false;
}

/** The hook the Chief's turn runs: score the person's own request, post the routing line, and return the prompt note. */
export function runAutoPickForChiefTurn(args: {
  isChief: boolean;
  canDelegate: boolean;
  message: Message | undefined;
  peers: readonly InstalledBotInput[];
  post: (text: string, pick: NonNullable<Message["autoPick"]>) => void;
}): string {
  if (!args.isChief || !args.canDelegate || !args.message) return "";
  if (workOrigin(args.message).kind !== "user") return "";
  const text = args.message.text ?? "";
  if (!text.trim()) return "";
  const attachments: AutoPickAttachment[] = conversationAttachments([args.message]).map((file) => ({ name: file.name, kind: kindOf(file.name) }));
  const indexed = [...installedBotCandidates(args.peers), ...templateCandidates()];
  const result = scoreIndexed(text, attachments, indexed);
  if (!result) return hasNonLatinLetter(text) ? autoPickLanguageNote() : "";
  args.post(autoPickLine(result), autoPickMark(result));
  return autoPickNote(result, attachments.map((attachment) => attachment.name));
}
