import { scoreAutoPick, type AutoPickAttachment, type AutoPickCandidate } from "../auto-pick.ts";

export type RouteTargetKind = "bot" | "system" | "role";

/** A routing destination: a bot, a System, or a Company role. */
export interface RouteTarget {
  id: string;
  name: string;
  description: string;
  kind: RouteTargetKind;
}

export type RouteMethod = "explicit" | "llm" | "auto-pick" | "keyword" | "none";

export interface RouteDecision {
  target: RouteTarget | null;
  method: RouteMethod;
  confidence: number;
  reasons: string[];
}

/** A model call supplied by the caller: prompt in, raw reply out. The router never calls a model itself. */
export type LlmClassifier = (prompt: string) => Promise<string>;

/** The classification prompt: the request plus every target the model may pick, nothing else. */
export function buildClassifyPrompt(text: string, targets: readonly RouteTarget[]): string {
  const lines = targets.map((target) => `- ${target.id} [${target.kind}] ${target.name}: ${target.description}`);
  return [
    "Route this request to exactly one target, or to none.",
    `Request: ${text}`,
    "Targets:",
    ...lines,
    'Reply with JSON only: {"targetId": "<id>" | null, "confidence": 0-1, "reason": "<one sentence>"}.',
  ].join("\n");
}

export interface ClassifyReply {
  target: RouteTarget;
  confidence: number;
  reason?: string;
}

/** Parses a classifier reply, returning null when it is malformed, names an unknown target, or picks none. */
export function parseClassifyReply(reply: string, targets: readonly RouteTarget[]): ClassifyReply | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/u.exec(reply);
  const text = (fenced?.[1] ?? reply).trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  if (record["targetId"] === null) return null;
  if (typeof record["targetId"] !== "string") return null;
  const target = targets.find((candidate) => candidate.id === record["targetId"]);
  if (!target) return null;
  const confidence = typeof record["confidence"] === "number" ? record["confidence"] : 0;
  if (confidence < 0 || confidence > 1) return null;
  const reason = typeof record["reason"] === "string" ? record["reason"] : undefined;
  return { target, confidence, ...(reason !== undefined ? { reason } : {}) };
}

const KEYWORD_STOPWORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "into", "your", "you", "please",
  "can", "could", "would", "should", "will", "what", "when", "where", "which", "who",
  "how", "why", "not", "but", "then", "than", "also", "just", "about", "over", "under",
  "after", "before", "between", "through", "during", "each", "every", "some", "any",
  "all", "both", "more", "most", "other", "same", "such", "only", "own", "its",
  "their", "them", "they", "are", "were", "been", "have", "has", "had", "does",
  "make", "get", "let", "use", "using", "used", "one", "two",
]);

function keywordTokens(text: string): Set<string> {
  const found = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)) {
    if (raw.length < 3 || KEYWORD_STOPWORDS.has(raw)) continue;
    found.add(raw);
  }
  return found;
}

/** Token overlap against Systems and Company roles: a name word pays 6, a description word pays 2. */
export function keywordRoute(text: string, targets: readonly RouteTarget[]): RouteDecision | null {
  const request = keywordTokens(text);
  const scored = targets
    .map((target) => {
      let score = 0;
      const matched: string[] = [];
      for (const token of keywordTokens(target.name)) {
        if (request.has(token)) {
          score += 6;
          matched.push(token);
        }
      }
      for (const token of keywordTokens(target.description)) {
        if (request.has(token)) {
          score += 2;
          if (!matched.includes(token)) matched.push(token);
        }
      }
      return { target, score, matched };
    })
    .sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (!top || top.score < 6) return null;
  const runnerUp = scored[1];
  if (runnerUp && top.score - runnerUp.score < 2) return null;
  return {
    target: top.target,
    method: "keyword",
    confidence: top.score >= 12 ? 0.85 : 0.7,
    reasons: [`matches ${top.matched.slice(0, 2).map((token) => `'${token}'`).join(", ")}`],
  };
}

export interface RouteRequestArgs {
  text: string;
  attachments?: readonly AutoPickAttachment[];
  bots: readonly AutoPickCandidate[];
  systems?: readonly RouteTarget[];
  roles?: readonly RouteTarget[];
  /** The LLM classification tier. Absent, it never runs and the deterministic tiers decide alone. */
  classify?: LlmClassifier;
  /** The confidence a classifier pick must reach. Defaults to 0.7. */
  minConfidence?: number;
}

/**
 * Routes a request: an explicitly named bot wins first, then the LLM tier when one is given, then the
 * deterministic auto-pick over bots, then keyword overlap over Systems and Company roles. A classifier
 * that fails, answers malformed JSON, names an unknown target or stays under confidence falls through
 * to the deterministic tiers instead of failing the turn.
 */
export async function routeRequest(args: RouteRequestArgs): Promise<RouteDecision> {
  const attachments = args.attachments ?? [];
  const minConfidence = args.minConfidence ?? 0.7;
  const systems = args.systems ?? [];
  const roles = args.roles ?? [];
  const autoPick = scoreAutoPick(args.text, attachments, args.bots);
  if (autoPick?.explicit) {
    return {
      target: { id: autoPick.candidate.id, name: autoPick.candidate.name, description: autoPick.candidate.description, kind: "bot" },
      method: "explicit",
      confidence: autoPick.confidence,
      reasons: autoPick.reasons,
    };
  }
  const allTargets: RouteTarget[] = [
    ...args.bots.map((bot) => ({ id: bot.id, name: bot.name, description: bot.description, kind: "bot" as const })),
    ...systems,
    ...roles,
  ];
  if (args.classify && allTargets.length > 0) {
    try {
      const reply = await args.classify(buildClassifyPrompt(args.text, allTargets));
      const parsed = parseClassifyReply(reply, allTargets);
      if (parsed && parsed.confidence >= minConfidence) {
        return {
          target: parsed.target,
          method: "llm",
          confidence: parsed.confidence,
          reasons: [parsed.reason ?? "the model picked this target"],
        };
      }
    } catch {
      // The deterministic tiers below decide instead.
    }
  }
  if (autoPick) {
    return {
      target: { id: autoPick.candidate.id, name: autoPick.candidate.name, description: autoPick.candidate.description, kind: "bot" },
      method: "auto-pick",
      confidence: autoPick.confidence,
      reasons: autoPick.reasons,
    };
  }
  const keyword = keywordRoute(args.text, [...systems, ...roles]);
  if (keyword) return keyword;
  return { target: null, method: "none", confidence: 0, reasons: ["no bot, system or role matched this request"] };
}
