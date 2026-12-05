// The delegation gate: per bot, off unless the person turns it on. When on, a bot's
// coordinate_bots handoff waits in the review queue for a human answer instead of
// spawning subagents. Default off: the Coordinator delegates constantly in Company rooms,
// so gating is opt-in per bot.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const DELEGATION_GATE_FILE = "delegation-gate.json";

export type DelegationGateMode = "off" | "ask";

function gatePath(dataDir: string): string {
  return join(dataDir, DELEGATION_GATE_FILE);
}

function readGates(dataDir: string): Record<string, DelegationGateMode> {
  const path = gatePath(dataDir);
  if (!existsSync(path)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const bots = (parsed as { bots?: unknown }).bots;
    if (!bots || typeof bots !== "object" || Array.isArray(bots)) return {};
    const out: Record<string, DelegationGateMode> = {};
    for (const [botId, mode] of Object.entries(bots as Record<string, unknown>)) {
      if (typeof botId === "string" && botId.length <= 128 && (mode === "off" || mode === "ask")) out[botId] = mode;
    }
    return out;
  } catch {
    return {};
  }
}

function writeGates(dataDir: string, bots: Record<string, DelegationGateMode>): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(gatePath(dataDir), `${JSON.stringify({ version: 1, bots }, null, 2)}\n`, { mode: 0o600 });
}

/** This bot's gate: "ask" only when the person turned it on; anything else is off. */
export function delegationGateFor(botId: string, dataDir: string = DATA_DIR): DelegationGateMode {
  if (!botId) return "off";
  return readGates(dataDir)[botId] ?? "off";
}

/** Turns the gate on or off for one bot; false when the bot id or mode is not usable. */
export function setDelegationGate(botId: string, mode: DelegationGateMode, dataDir: string = DATA_DIR): boolean {
  if (!botId || botId.length > 128 || (mode !== "off" && mode !== "ask")) return false;
  const bots = readGates(dataDir);
  if (mode === "off") delete bots[botId];
  else bots[botId] = mode;
  writeGates(dataDir, bots);
  return true;
}
