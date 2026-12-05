import type { ModelCatalog } from "./contracts.ts";
import type { Decider } from "./decider/index.ts";
import { DEFAULT_DECIDER_TIMEOUT_MS } from "./decider/index.ts";
import { contextWindowFor } from "./context-budget.ts";
import { localModelAllowed, type MemoryHeadroom } from "./memory-guard.ts";
import type { TurnSignals, TurnTier } from "./turn-route.ts";
import type { RouteResult } from "./turn-route.ts";
import type { EffortLevel } from "../shared/wire.ts";

/** The decider's answer is trusted only this sure: Jev's 0.6 threshold was measured against Jev alone, so a
 * different decision model needs its own labelled replay before this number is trusted for it. */
export const AUTO_ROUTER_DECIDER_THRESHOLD = 0.6;
/** The classifier reads at most this much of the last user message. */
export const AUTO_ROUTER_CLASSIFY_CHARS = 2_000;
/** A quick model keeps this share of its window for the turn; a full model keeps a tenth in reserve. */
const QUICK_CONTEXT_SHARE = 0.6;
const FULL_CONTEXT_SHARE = 0.9;

export type TurnClassifier = (text: string) => Promise<TurnTier | null>;

/** A decider-backed simple/complex classifier. Anything the decider cannot answer — no key, switched off,
 * timeout, an answer under the threshold — comes back null and the deterministic classifier decides instead.
 * The router never waits on a classifier that cannot answer: the decider's own timeout bounds the call. */
export function createTurnClassifier(decider: Decider): TurnClassifier {
  return async (text: string): Promise<TurnTier | null> => {
    const clipped = text.slice(0, AUTO_ROUTER_CLASSIFY_CHARS);
    if (!clipped.trim()) return null;
    const result = await decider.choose(
      "turnRoute",
      { text: clipped },
      {
        instructions: "Is this request a short chat line or work that needs a strong model?",
        options: {
          simple: "a short chat line: a greeting, a thanks, a one-line question with no work attached",
          complex: "work: building, fixing, researching, writing, planning, or anything long or involved",
        },
      },
      { timeoutMs: DEFAULT_DECIDER_TIMEOUT_MS },
    );
    if (!result.ok) return null;
    const answer = result.answers;
    if ((answer.choice !== "simple" && answer.choice !== "complex") || answer.pTop < AUTO_ROUTER_DECIDER_THRESHOLD) return null;
    return answer.choice;
  };
}

export interface AutoRouteFallback {
  instanceId: string;
  model: string;
}

export interface AutoRouteOptions {
  /** Decider-backed classifier; when absent or returning null, the deterministic tier decides. */
  classify?: TurnClassifier;
  /** Free models the simple route may use, best first (the runtime free-model list). */
  freeModels?: readonly string[];
  /** Ordered fallback models for the complex route: the bot's own list, then the global backup. */
  fallbacks?: readonly AutoRouteFallback[];
  /** A local Ollama model the simple route may use when the memory guard allows it. */
  localModel?: string;
  /** Measured memory headroom; absent means the local model is never chosen. */
  memory?: MemoryHeadroom;
  /** Plan mode: keep the configured model, report mode "plan", no downgrade. */
  planMode?: boolean;
}

export interface AutoRouteDetail {
  method: "auto";
  tierSource: "decider" | "deterministic" | "plan";
  /** Candidate models considered, in order, ending with the one chosen. */
  tried: string[];
  reasons: string[];
}

export type AutoRouteResult = RouteResult & { mode?: "plan"; route: AutoRouteDetail };

export interface AutoRouteInput {
  signals: TurnSignals;
  /** The deterministic tier, computed by the caller. */
  deterministicTier: TurnTier;
  /** The fast sibling of the configured model, when one exists. */
  fastModel?: string;
  model: string;
  effort?: EffortLevel;
  variant?: string;
  catalog?: ModelCatalog;
  contextTokens?: number;
  refused?: ReadonlySet<string>;
  auto: AutoRouteOptions;
}

function fitsWindow(model: string, catalog: ModelCatalog | undefined, contextTokens: number | undefined, share: number): boolean {
  if (contextTokens === undefined) return true;
  return contextTokens <= contextWindowFor(model, catalog) * share;
}

/** The live auto-router: plan mode keeps the configured model; a simple turn tries the fast sibling, the
 * free models, the local model and finally the configured model; a complex turn keeps the configured model
 * and walks the ordered fallback chain when it was refused. A candidate is skipped when it was refused or
 * the conversation no longer fits its window; the local model is skipped while memory is short. When
 * nothing else fits, the configured model runs, exactly as it would without a router. */
export async function autoRouteTurn(input: AutoRouteInput): Promise<AutoRouteResult> {
  const { auto } = input;
  const refused = input.refused ?? new Set<string>();
  const keep: RouteResult = { tier: null, model: input.model, effort: input.effort, variant: input.variant };
  if (auto.planMode) {
    return {
      ...keep,
      mode: "plan",
      route: { method: "auto", tierSource: "plan", tried: [input.model], reasons: ["plan mode: the configured model plans, tools stay off"] },
    };
  }
  let tier = input.deterministicTier;
  let tierSource: "decider" | "deterministic" = "deterministic";
  if (auto.classify) {
    try {
      const classified = await auto.classify(input.signals.text);
      if (classified) {
        tier = classified;
        tierSource = "decider";
      }
    } catch {
      // The deterministic tier below decides instead.
    }
  }
  const dropEffort = (model: string): { effort?: EffortLevel; variant?: string } =>
    model === input.model ? { effort: input.effort, variant: input.variant } : {};
  const tried: string[] = [];
  const reasons: string[] = [`tier ${tier} (${tierSource})`];
  if (tier === "simple") {
    const candidates: string[] = [];
    if (input.fastModel && input.fastModel !== input.model) candidates.push(input.fastModel);
    for (const free of auto.freeModels ?? []) if (free !== input.model && !candidates.includes(free)) candidates.push(free);
    if (auto.localModel && auto.localModel !== input.model && !candidates.includes(auto.localModel)) candidates.push(auto.localModel);
    candidates.push(input.model);
    for (const candidate of candidates) {
      tried.push(candidate);
      if (candidate === input.model) {
        // Last resort: the configured model always runs when reached; the window checks below
        // only ever rule out an alternative.
        return { tier, model: candidate, ...dropEffort(candidate), route: { method: "auto", tierSource, tried, reasons } };
      }
      if (refused.has(candidate)) {
        reasons.push(`${candidate} was refused`);
        continue;
      }
      if (candidate === auto.localModel) {
        if (!auto.memory || !localModelAllowed(auto.memory)) {
          reasons.push("local model skipped: memory is short");
          continue;
        }
      }
      const share = candidate === input.fastModel ? QUICK_CONTEXT_SHARE : FULL_CONTEXT_SHARE;
      if (!fitsWindow(candidate, input.catalog, input.contextTokens, share)) {
        reasons.push(`${candidate} no longer fits the conversation`);
        continue;
      }
      reasons.push(`simple turn runs on ${candidate}`);
      return { tier, model: candidate, ...dropEffort(candidate), quickModel: input.catalog?.options.find((option) => option.id === candidate)?.label ?? candidate, route: { method: "auto", tierSource, tried, reasons } };
    }
  }
  if (!tried.includes(input.model)) tried.push(input.model);
  if (refused.has(input.model)) {
    reasons.push(`${input.model} was refused`);
    for (const fallback of auto.fallbacks ?? []) {
      if (fallback.model === input.model || refused.has(fallback.model)) continue;
      tried.push(fallback.model);
      if (!fitsWindow(fallback.model, input.catalog, input.contextTokens, FULL_CONTEXT_SHARE)) {
        reasons.push(`${fallback.model} no longer fits the conversation`);
        continue;
      }
      reasons.push(`complex turn falls back to ${fallback.model}`);
      return { tier, model: fallback.model, route: { method: "auto", tierSource, tried, reasons } };
    }
    reasons.push("no fallback fits; the configured model runs");
  } else {
    reasons.push("no simpler model fits; the configured model runs");
  }
  return { tier, model: input.model, ...dropEffort(input.model), route: { method: "auto", tierSource, tried, reasons } };
}
