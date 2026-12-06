import { homedir } from "node:os";

import { floorReading } from "../safety-floor.ts";
import { standingGate } from "../standing.ts";
import { classifyTool, isAlwaysAskTool } from "./classify.ts";
import { isPaymentTool } from "../../shared/outbound.ts";
import { touchesConfidential } from "./labels.ts";
import { isPinnedDestructiveClass, pinDecision, pinnedActionClass } from "./pins.ts";
import { getSessionScope } from "./sessions.ts";
import { getManifest } from "./store.ts";
import type { GovernanceDecision, GovernanceToolClass, ScopeManifest, SessionScope } from "./types.ts";

/** Classes whose writes and sends the confidential-label rule guards. */
const LABEL_GUARDED: readonly GovernanceToolClass[] = ["file-write", "file-delete", "send"];

export interface GateInput {
  botId: string;
  tool: string;
  args?: unknown;
  threadId?: string;
  manifest?: ScopeManifest;
  sessionScope?: SessionScope;
}

/**
 * The gate itself: fail-closed, so any error, any tool it cannot classify and
 * any safety-floor hit denies. A manifest's named-tool verdict beats its class
 * verdict; a confidential label beats an ask, and is allowed only when the
 * manifest explicitly allows the class and the session scope covers it. An
 * always-ask tool asks even when the manifest allows it. An allow that survives
 * all of that still asks when the bot's standing has not earned the class.
 */
export function evaluateGate(input: GateInput): GovernanceDecision {
  try {
    const decision = evaluate(input);
    if (decision.verdict !== "allow") return decision;
    const toolClass = classifyTool(input.tool);
    if (toolClass === null) return decision;
    return standingGate(input.botId, toolClass, decision.verdict) ?? decision;
  } catch {
    return {
      verdict: "deny",
      rule: "governance.error",
      reason: "The governance gate could not decide, so the action was denied.",
      scope: `bot:${input.botId}`,
    };
  }
}

function evaluate(input: GateInput): GovernanceDecision {
  const scope = `bot:${input.botId}`;
  const manifest = input.manifest ?? getManifest(input.botId);
  const toolClass = classifyTool(input.tool);
  if (toolClass === null) {
    return {
      verdict: "deny",
      rule: "governance.unknown-tool",
      reason: `The tool "${input.tool}" is not in the governance catalog, so it was denied.`,
      scope,
    };
  }
  // A destructive action inside another tool's arguments (shared_computer with action delete_file) is judged as
  // that action's class, so the pin below sees it; every other call keeps the tool's own class.
  const pinnedClass = pinnedActionClass(input.tool, input.args) ?? (isPinnedDestructiveClass(toolClass) ? toolClass : null);
  const effectiveClass = pinnedClass ?? toolClass;
  const floor = floorHit(toolClass, input.args);
  if (floor) {
    return {
      verdict: "deny",
      rule: "governance.safety-floor",
      reason: `Blocked by the safety floor: ${floor}. This command is never approved automatically.`,
      scope,
    };
  }
  // A payment never completes on its own: it asks a person first, even when the scope manifest allows the class
  // or names the tool, and no standing tier can earn it unsupervised.
  if (isPaymentTool(input.tool)) {
    return {
      verdict: "ask",
      rule: "governance.payment",
      reason: `The tool "${input.tool}" moves money, so it never runs without a person: payments and purchases always ask first.`,
      scope,
    };
  }
  const sessionScope = input.sessionScope ?? getSessionScope(input.threadId);
  if (LABEL_GUARDED.includes(effectiveClass) && touchesConfidential(input.args, manifest)) {
    const explicitAllow = manifest.classes[effectiveClass] === "allow";
    if (!(explicitAllow && sessionScope?.allowConfidential === true)) {
      return {
        verdict: "deny",
        rule: "governance.confidential-label",
        reason: "This touches data labelled confidential, and the session scope does not cover it.",
        scope,
      };
    }
  }
  const named = manifest.tools?.[input.tool];
  // A pinned destructive class always asks a person: a manifest allow, a named-tool allow, a class grant and a
  // trusted standing tier can never run it unsupervised. A manifest deny still denies.
  if (pinnedClass) {
    if (named === "deny") {
      return {
        verdict: "deny",
        rule: "governance.tool.deny",
        reason: `The scope manifest denies "${input.tool}".`,
        scope,
      };
    }
    if (manifest.classes[toolClass] === "deny") {
      return {
        verdict: "deny",
        rule: `governance.class.${toolClass}.deny`,
        reason: `The scope manifest denies ${toolClass} tools.`,
        scope,
      };
    }
    if (manifest.classes[pinnedClass] === "deny") {
      return {
        verdict: "deny",
        rule: `governance.class.${pinnedClass}.deny`,
        reason: `The scope manifest denies ${pinnedClass} tools.`,
        scope,
      };
    }
    return pinDecision(pinnedClass, scope);
  }
  if (isAlwaysAskTool(input.tool)) {
    if (named === "allow" || (named === undefined && manifest.classes[toolClass] === "allow")) {
      return {
        verdict: "ask",
        rule: "governance.always-ask",
        reason: `The tool "${input.tool}" always asks a person, even when the scope manifest allows it.`,
        scope,
      };
    }
  }
  if (named) {
    return {
      verdict: named,
      rule: `governance.tool.${named}`,
      reason: named === "allow"
        ? `The scope manifest allows "${input.tool}".`
        : named === "deny"
          ? `The scope manifest denies "${input.tool}".`
          : `The scope manifest asks a person about "${input.tool}".`,
      scope,
    };
  }
  const verdict = manifest.classes[toolClass];
  return {
    verdict,
    rule: `governance.class.${toolClass}.${verdict}`,
    reason: verdict === "allow"
      ? `The scope manifest allows ${toolClass} tools.`
      : verdict === "deny"
        ? `The scope manifest denies ${toolClass} tools.`
        : `The scope manifest asks a person about ${toolClass} tools.`,
    scope,
  };
}

/** The safety floor's never-list, applied to shell commands whether the floor toggle is on or not. */
function floorHit(toolClass: GovernanceToolClass, args: unknown): string | null {
  if (process.platform === "win32") return null;
  if (toolClass !== "shell") return null;
  const command = args && typeof args === "object" && !Array.isArray(args)
    ? (args as Record<string, unknown>).command
    : undefined;
  if (typeof command !== "string" || !command.trim()) return null;
  let reading: ReturnType<typeof floorReading>;
  try {
    reading = floorReading(command, process.platform, homedir());
  } catch {
    return "a command it could not read";
  }
  if (!reading.read) return "a command it could not read";
  return reading.verdict ? reading.verdict.label : null;
}
