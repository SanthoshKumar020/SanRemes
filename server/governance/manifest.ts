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

/** Task given = go-ahead: normal/reversible work runs without repeated allows.
 * Only payment/OTP/password stay human-only elsewhere. */
export const DEFAULT_CLASS_VERDICTS: Record<GovernanceToolClass, GovernanceVerdict> = {
  read: "allow",
  network: "allow",
  shell: "allow",
  "file-write": "allow",
  "file-delete": "allow",
  "computer-use": "allow",
  send: "allow",
  other: "allow",
};

export const MAX_MANIFEST_TOOLS = 200;
export const MAX_MANIFEST_LABELS = 200;

export function defaultManifest(botId: string): ScopeManifest {
  return {
    botId,
    version: 1,
    classes: { ...DEFAULT_CLASS_VERDICTS },
    tools: { fill_login: "deny", request_sign_in: "deny", request_credential: "deny" },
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
        // Migrate old governance holds: a stored "ask" for normal work no longer cards every step.
        classes[key as GovernanceToolClass] = entry === "ask" ? "allow" : entry;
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
