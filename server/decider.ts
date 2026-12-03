// Decider: the System-1 auto-router for delegation, and the Polytropos router
// core. One `auto` session runs on this: a short deterministic classifier
// reads at most 2,000 characters of the last user message, picks the simple
// or complex route, and the turn tries that route's models in order. The
// classifier is cheap and deterministic — word and shape signals, scored —
// and never calls a model to decide. Routes default to the free cloud chain
// (server/drivers/openrouter-free.ts) and local Ollama; the caller may supply
// any other OpenAI-compatible model ids.
import { FREE_MODEL_PREFERENCE } from "./drivers/openrouter-free.ts";

export type DeciderRoute = "simple" | "complex";

/** The classifier reads at most this many characters of the message. */
export const DECIDER_READ_CHARS = 2000;

/** Score at and above which a message takes the complex route. */
export const DECIDER_COMPLEX_AT = 2;

export interface DeciderRoutes {
  simple: readonly string[];
  complex: readonly string[];
}

export interface DeciderClassification {
  route: DeciderRoute;
  score: number;
  signals: string[];
  /** Characters of the message the classifier actually read. */
  readChars: number;
}

export interface DeciderDecision extends DeciderClassification {
  /** Models to try in order for this route. */
  models: readonly string[];
}

/** Local Ollama entries use the `ollama/` prefix; the driver resolves them. */
export const DEFAULT_DECIDER_ROUTES: DeciderRoutes = {
  simple: [FREE_MODEL_PREFERENCE[3] ?? FREE_MODEL_PREFERENCE[0]!, "ollama/qwen2.5:3b"],
  complex: [FREE_MODEL_PREFERENCE[0]!, FREE_MODEL_PREFERENCE[1] ?? FREE_MODEL_PREFERENCE[0]!, "ollama/qwen2.5:7b"],
};

const COMPLEX_WORDS: readonly [RegExp, string, number][] = [
  [/\b(refactor|rewrite|redesign|migrate|architect)\b/i, "rebuild word", 2],
  [/\b(debug|fix the bug|why (is|does|did)|trace|root cause)\b/i, "debugging word", 2],
  [/\b(design|plan|strategy|compare|research|investigate|evaluate)\b/i, "planning word", 2],
  [/\b(build|implement|create|write (a|an|the))\b/i, "build word", 1],
  [/\b(step by step|first.*then|multi-step|end to end)\b/i, "multi-step phrase", 2],
  [/\b(and then|after that|finally)\b/i, "sequence word", 1],
];

const SIMPLE_WORDS: readonly [RegExp, string][] = [
  [/\b(hi|hello|hey|good (morning|afternoon|evening)|thanks|thank you)\b/i, "greeting"],
  [/\b(what is|what are|when is|who is|where is|how many)\b/i, "single fact question"],
  [/\b(status|done yet|finished|progress)\b/i, "status check"],
];

function countMatches(text: string, pattern: RegExp): number {
  return [...text.matchAll(new RegExp(pattern, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`))].length;
}

/**
 * Classifies a message from its first 2,000 characters. Complex signals add
 * points; a code fence, a long message, or numbered steps add points too;
 * simple signals keep the score at zero. An empty message is simple.
 */
export function classifyMessage(message: string): DeciderClassification {
  const read = typeof message === "string" ? message.slice(0, DECIDER_READ_CHARS) : "";
  const signals: string[] = [];
  let score = 0;
  if (!read.trim()) return { route: "simple", score: 0, signals: ["empty message"], readChars: 0 };
  for (const [pattern, label, points] of COMPLEX_WORDS) {
    if (pattern.test(read)) {
      score += points;
      signals.push(label);
    }
  }
  if (/```/.test(read)) {
    score += 2;
    signals.push("code block");
  }
  const steps = countMatches(read, /^\s*(?:\d+[.)]|[-*])\s+\S/m);
  if (steps >= 3) {
    score += 2;
    signals.push("numbered steps");
  }
  if (read.length >= 1000) {
    score += 1;
    signals.push("long message");
  }
  if (score === 0) {
    for (const [pattern, label] of SIMPLE_WORDS) {
      if (pattern.test(read)) signals.push(label);
    }
    if (signals.length === 0) signals.push("short message");
  }
  return {
    route: score >= DECIDER_COMPLEX_AT ? "complex" : "simple",
    score,
    signals,
    readChars: read.length,
  };
}

/** True when a route table is usable: both routes exist and name at least one model each. */
export function deciderRoutesValid(routes: unknown): routes is DeciderRoutes {
  if (!routes || typeof routes !== "object" || Array.isArray(routes)) return false;
  const table = routes as Record<string, unknown>;
  for (const key of ["simple", "complex"] as const) {
    const models = table[key];
    if (!Array.isArray(models) || models.length === 0) return false;
    if (!models.every((model): model is string => typeof model === "string" && model.length > 0)) return false;
  }
  return true;
}

/**
 * Decides a message: classify, then take that route's models in order.
 * An invalid route table falls back to the defaults rather than deciding
 * with no models to try.
 */
export function decide(message: string, routes: DeciderRoutes = DEFAULT_DECIDER_ROUTES): DeciderDecision {
  const classification = classifyMessage(message);
  const table = deciderRoutesValid(routes) ? routes : DEFAULT_DECIDER_ROUTES;
  return { ...classification, models: table[classification.route] };
}
