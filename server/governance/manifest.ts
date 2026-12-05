import type { DataLabel, GovernanceToolClass, GovernanceVerdict, ScopeManifest } from "./types.ts";

export const GOVERNANCE_TOOL_CLASSES: readonly GovernanceToolClass[] = [
  "shell",
  "file-write",
  "file-delete",
  "computer-use",
  "send",
  "network",
  "read",
  "other",
];

/** Class verdicts a bot with no stored manifest gets: reads and network run, anything that
 * changes state or reaches a person asks, nothing else is assumed. */
export const DEFAULT_CLASS_VERDICTS: Record<GovernanceToolClass, GovernanceVerdict> = {
  read: "allow",
  network: "allow",
  shell: "ask",
  "file-write": "ask",
  "file-delete": "ask",
  "computer-use": "ask",
  send: "ask",
  other: "ask",
};

export const MAX_MANIFEST_TOOLS = 200;
export const MAX_MANIFEST_LABELS = 200;

/** First-party coordination and proposal tools, allowed by default: each surfaces its own confirmation (a proposal
 * receipt with Undo, or the delegation gate for handoffs), and the other class has no in-flow grant, so leaving them
 * at ask would card every handoff and proposal with no way to make it stop. Names are the resolved ones the gate
 * sees: create_trigger and manage_trigger arrive as trigger, a manage_trigger delete as delete_trigger. */
export const DEFAULT_TOOL_VERDICTS: Record<string, GovernanceVerdict> = {
  coordinate_bots: "allow",
  propose_profile: "allow",
  propose_team_setup: "allow",
  propose_bot_deletion: "allow",
  create_bot: "allow",
  skill_manage: "allow",
  trigger: "allow",
  delete_trigger: "allow",
};

export function defaultManifest(botId: string): ScopeManifest {
  return {
    botId,
    version: 1,
    classes: { ...DEFAULT_CLASS_VERDICTS },
    tools: { ...DEFAULT_TOOL_VERDICTS, fill_login: "deny", request_sign_in: "deny", request_credential: "deny" },
    updatedAt: new Date().toISOString(),
  };
}

/** A manifest that denies every class: what a stored manifest that cannot be read becomes. */
export function denyAllManifest(botId: string): ScopeManifest {
  const classes = {} as Record<GovernanceToolClass, GovernanceVerdict>;
  for (const name of GOVERNANCE_TOOL_CLASSES) classes[name] = "deny";
  return { botId, version: 1, classes, updatedAt: new Date().toISOString() };
}

const isVerdict = (value: unknown): value is GovernanceVerdict =>
  value === "allow" || value === "deny" || value === "ask";

const isLabel = (value: unknown): value is DataLabel =>
  value === "public" || value === "internal" || value === "confidential";

function cleanMap<T>(value: unknown, check: (entry: unknown) => entry is T, max: number): Record<string, T> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, T> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!key || key.length > 256 || !check(entry)) continue;
    out[key] = entry;
    if (Object.keys(out).length >= max) break;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * A stored or client-supplied manifest, sanitised: unknown classes, tools and
 * labels are dropped, missing classes take the defaults, and anything that is
 * not a manifest at all is null. `updatedAt` is always stamped here.
 */
export function normalizeManifest(value: unknown, botId: string): ScopeManifest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.version !== 1) return null;
  if (typeof record.botId === "string" && record.botId !== botId) return null;
  const classes = { ...DEFAULT_CLASS_VERDICTS };
  if (record.classes && typeof record.classes === "object" && !Array.isArray(record.classes)) {
    for (const [key, entry] of Object.entries(record.classes as Record<string, unknown>)) {
      if ((GOVERNANCE_TOOL_CLASSES as readonly string[]).includes(key) && isVerdict(entry)) {
        classes[key as GovernanceToolClass] = entry;
      }
    }
  }
  const tools = cleanMap(record.tools, isVerdict, MAX_MANIFEST_TOOLS);
  const labels = cleanMap(record.labels, isLabel, MAX_MANIFEST_LABELS);
  const intent = typeof record.intent === "string" && record.intent.trim()
    ? record.intent.trim().slice(0, 500)
    : undefined;
  return {
    botId,
    version: 1,
    ...(intent ? { intent } : {}),
    classes,
    ...(tools ? { tools } : {}),
    ...(labels ? { labels } : {}),
    updatedAt: new Date().toISOString(),
  };
}
