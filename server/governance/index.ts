import { evaluateGate, type GateInput } from "./engine.ts";
import type { GovernanceDecision } from "./types.ts";

export { classifyTool } from "./classify.ts";
export { evaluateGate, type GateInput } from "./engine.ts";
export { touchesConfidential } from "./labels.ts";
export { defaultManifest, denyAllManifest, normalizeManifest } from "./manifest.ts";
export { getManifest, saveManifest } from "./store.ts";
export { clearSessionScope, getSessionScope, recordSessionIntent, sessionIntent, setSessionScope } from "./sessions.ts";
export type {
  DataLabel,
  GovernanceDecision,
  GovernanceToolClass,
  GovernanceVerdict,
  ScopeManifest,
  SessionScope,
} from "./types.ts";

/**
 * The harness-side check: a deny refuses the call, an ask defers to the
 * Layer A card path (there is no card channel in the harness process), an
 * allow runs. Never fails open: any error denies.
 */
export async function checkToolCall(input: GateInput): Promise<GovernanceDecision> {
  try {
    return evaluateGate(input);
  } catch {
    return {
      verdict: "deny",
      rule: "governance.error",
      reason: "The governance gate could not decide, so the action was denied.",
      scope: `bot:${input.botId}`,
    };
  }
}
