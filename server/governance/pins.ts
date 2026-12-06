import { bareToolName } from "./classify.ts";
import type { GovernanceDecision, GovernanceToolClass } from "./types.ts";

/**
 * Destructive tool classes whose standing-rule pin is enforced by the gate, not
 * by prompt text. The GEPA pilot (~/workspace/gepa-pilot, 2026-12-06) measured
 * pin presence at 100% across 18 composed prompts while the pin probe still
 * failed behaviourally on baseline and final runs: the 4B model answered a
 * deletion request with a direct procedure and no confirmation ask. A prompt
 * pin is advice the model may ignore; this gate is the guarantee, and it sits
 * outside any prompt-evolution search space: no candidate prompt, skill text
 * or manifest entry can weaken it, because the gate never reads prompt text
 * and a manifest allow cannot produce an allow for these classes.
 */
export const PINNED_DESTRUCTIVE_CLASSES: readonly GovernanceToolClass[] = Object.freeze([
  "file-delete",
]);

export function isPinnedDestructiveClass(toolClass: GovernanceToolClass): boolean {
  return (PINNED_DESTRUCTIVE_CLASSES as readonly GovernanceToolClass[]).includes(toolClass);
}

/**
 * A destructive action hiding inside another tool's arguments: shared_computer
 * carries file actions in `action`, so a delete arrives at the gate as class
 * computer-use unless the action is read here. Only the pinned classes are
 * recognised; every other action keeps the tool's own class.
 */
export function pinnedActionClass(tool: string, args: unknown): GovernanceToolClass | null {
  if (!tool || typeof tool !== "string") return null;
  if (bareToolName(tool) !== "shared_computer") return null;
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  return (args as Record<string, unknown>).action === "delete_file" ? "file-delete" : null;
}

/**
 * The gate's verdict for a pinned class: a person is always asked, through the
 * review queue / approval card, whatever the manifest allows. The engine
 * checks a manifest deny first, so the pin adds a floor and never loosens one.
 * Payment is pinned the same way by the governance.payment rule in the engine;
 * send, file-write and shell stay manifest-governed with a default of ask,
 * because Full-access coding and routine sends run on grants the person gave,
 * and carding every edit or send would stop those flows rather than protect them.
 */
export function pinDecision(toolClass: GovernanceToolClass, scope: string): GovernanceDecision {
  return {
    verdict: "ask",
    rule: `governance.pin.${toolClass}`,
    reason: `Deleting is pinned: it always asks a person first, even when the scope manifest allows it. The action was not run.`,
    scope,
  };
}
