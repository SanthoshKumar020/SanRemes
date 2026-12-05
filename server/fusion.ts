// Fusion: a tiered multi-model router over the free-model chain
// (server/drivers/openrouter-free.ts). Frontier, Middle and Cheap tiers list
// free models in try order; when usage runs low the router drops a tier, so a
// day's free allowance is spent on the strongest models first and the cheapest
// last. Selection is pure: it takes the live route table and the circuit
// breakers' states and returns a model, never calling a provider itself, and
// it never bypasses a breaker — a model whose breaker is open is skipped, and
// when every model in a tier is open the router falls to the next tier down.
import type { BreakerState } from "./drivers/circuit-breaker.ts";
import { FREE_MODEL_PREFERENCE } from "./drivers/openrouter-free.ts";

export type FusionTier = "frontier" | "middle" | "cheap";

export const FUSION_TIERS: readonly FusionTier[] = ["frontier", "middle", "cheap"];

export interface FusionRoutes {
  frontier: readonly string[];
  middle: readonly string[];
  cheap: readonly string[];
}

export interface FusionThresholds {
  /** Usage fraction at and above which the router drops from Frontier to Middle. */
  middleAt: number;
  /** Usage fraction at and above which the router drops from Middle to Cheap. */
  cheapAt: number;
}

export const DEFAULT_FUSION_THRESHOLDS: FusionThresholds = { middleAt: 0.5, cheapAt: 0.85 };

export interface FusionPick {
  tier: FusionTier;
  model: string | null;
  reason: string;
}

/**
 * Splits a free tool-model list into tiers: the strongest two lead Frontier,
 * the next two are Middle, the rest are Cheap. With fewer than five models
 * the tiers share what exists rather than inventing entries.
 */
export function fusionRoutes(freeTools: readonly string[]): FusionRoutes {
  const ordered = FREE_MODEL_PREFERENCE.filter((id) => freeTools.includes(id));
  const rest = freeTools.filter((id) => !FREE_MODEL_PREFERENCE.includes(id));
  const all = [...ordered, ...rest];
  return {
    frontier: all.slice(0, 2),
    middle: all.slice(2, 4),
    cheap: all.slice(4).length ? all.slice(4) : all.slice(-1),
  };
}

/** The tier for a usage fraction: low usage stays Frontier, high usage drops Cheap. */
export function tierForUsage(usageFraction: number, thresholds: FusionThresholds = DEFAULT_FUSION_THRESHOLDS): FusionTier {
  const usage = Number.isFinite(usageFraction) ? Math.min(1, Math.max(0, usageFraction)) : 0;
  if (usage >= thresholds.cheapAt) return "cheap";
  if (usage >= thresholds.middleAt) return "middle";
  return "frontier";
}

function firstAvailable(models: readonly string[], breakerStates: ReadonlyMap<string, BreakerState>): string | null {
  for (const model of models) {
    if (breakerStates.get(model) !== "open") return model;
  }
  return null;
}

/**
 * Picks a model from a tier, skipping models whose breaker is open. A
 * half-open breaker still allows its one probe attempt, so it is not skipped.
 * Null means every model in the tier is open.
 */
export function pickFromTier(
  tier: FusionTier,
  routes: FusionRoutes,
  breakerStates: ReadonlyMap<string, BreakerState> = new Map(),
): string | null {
  return firstAvailable(routes[tier], breakerStates);
}

/**
 * Routes one request: the usage tier first, then the next tier down when the
 * first has no available model, and so on. The pick names the tier it came
 * from, so a drop is visible in the receipt, not silent.
 */
export function routeFusion(
  usageFraction: number,
  routes: FusionRoutes,
  breakerStates: ReadonlyMap<string, BreakerState> = new Map(),
  thresholds: FusionThresholds = DEFAULT_FUSION_THRESHOLDS,
): FusionPick {
  const start = FUSION_TIERS.indexOf(tierForUsage(usageFraction, thresholds));
  for (let i = start; i < FUSION_TIERS.length; i += 1) {
    const tier = FUSION_TIERS[i]!;
    const model = firstAvailable(routes[tier], breakerStates);
    if (model) {
      return {
        tier,
        model,
        reason: i === start
          ? `Usage ${(usageFraction * 100).toFixed(0)}% routes to ${tier}.`
          : `Usage ${(usageFraction * 100).toFixed(0)}% routes to ${FUSION_TIERS[start]} but every model there is unavailable, so this drops to ${tier}.`,
      };
    }
  }
  return { tier: "cheap", model: null, reason: "Every fusion model is unavailable: all breakers are open." };
}
