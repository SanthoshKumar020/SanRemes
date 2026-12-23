/**
 * Bounded self-improvement wire types. This is not AGI or recursive
 * self-modification: the app may collect allowlisted metrics, propose
 * playbook/config changes, and apply only validated, approved, reversible
 * bundles. No event or bundle field may carry user content or code.
 */

export type TelemetryTier = 0 | 1 | 2;

export const IMPROVEMENT_EVENT_NAMES = [
  "task_success",
  "task_correction",
  "connector_fail",
  "ui_rage_click",
  "ui_dead_click",
  "flow_abandon",
  "milestone",
  "thumbs_down",
] as const;
export type ImprovementEventName = (typeof IMPROVEMENT_EVENT_NAMES)[number];

export const DURATION_BUCKETS = ["lt_1s", "1_5s", "5_30s", "30_120s", "gt_120s"] as const;
export type DurationBucket = (typeof DURATION_BUCKETS)[number];

/** Metrics only. There is deliberately no text/content/message field. */
export interface ImprovementEvent {
  name: ImprovementEventName;
  ts: number;
  botId?: string;
  connectorId?: string;
  errorClass?: string;
  durationBucket?: DurationBucket;
  appVersion: string;
}

export type PlaybookScope = "global" | "company" | "bot";

export interface PlaybookBullet {
  id: string;
  scope: PlaybookScope;
  scopeId?: string;
  text: string;
  helpful: number;
  harmful: number;
  createdAt: number;
  updatedAt: number;
  source: "local-reflector" | "remote-bundle" | "owner" | "llm-reflector";
  approved: boolean;
}

export interface ConfigUi {
  homeOrder?: string[];
  hidden?: string[];
  density?: "comfortable" | "compact";
  copy?: Record<string, string>;
}

/** Declarative data only: prompts, playbook bullets, UI ordering/copy, flags. */
export interface ConfigBundle {
  bundleVersion: number;
  minAppVersion: string;
  cohort: string;
  expiresAt: string;
  /** Base64 Ed25519 signature over canonicalBundleBytes(bundle without signature). */
  signature?: string;
  canaryPercent?: number;
  prompts?: Record<string, string>;
  playbooks?: PlaybookBullet[];
  ui?: ConfigUi;
  flags?: Record<string, boolean>;
}

export interface ImprovementSettings {
  /** 0 = local only (default), 1 = share metrics, 2 = metrics + proposals. */
  tier: TelemetryTier;
  configUrl?: string;
  ingestUrl?: string;
  installId: string;
}

export type ProposalKind = "playbook" | "config" | "ui";
export type ProposalStatus = "pending" | "approved" | "rejected";

export interface ImprovementProposal {
  id: string;
  kind: ProposalKind;
  status: ProposalStatus;
  createdAt: number;
  source: string;
  rationale?: string;
  bullet?: PlaybookBullet;
  bundle?: ConfigBundle;
  ui?: ConfigUi;
  eval?: { pass: boolean; reasons: string[]; at: number };
}

export const RSI_CAPS = {
  eventBytes: 1024,
  eventsPerBatch: 100,
  bulletChars: 500,
  bulletsPerBundle: 100,
  playbookBullets: 200,
  promptChars: 4000,
  promptsPerBundle: 20,
  copyChars: 200,
  copyEntries: 50,
  uiListEntries: 50,
  flagsPerBundle: 50,
  bundleBytes: 65_536,
  playbookPromptChars: 2000,
} as const;

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/;
const KEY_RE = /^[a-z][a-z0-9_.-]{0,63}$/;

const BANNED_PATTERNS: Array<{ re: RegExp; why: string }> = [
  { re: /<\s*script\b/i, why: "script tag" },
  { re: /<\s*(iframe|object|embed|form|img|svg|a)\b[^>]*\bon\w+\s*=/i, why: "html event handler" },
  { re: /\bjavascript\s*:/i, why: "javascript: url" },
  { re: /\bdata\s*:\s*text\/html/i, why: "data:text/html url" },
  { re: /\bon(error|click|load|mouseover)\s*=/i, why: "inline event handler" },
  { re: /\beval\s*\(/i, why: "eval()" },
  { re: /\bnew\s+Function\s*\(/i, why: "Function constructor" },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, why: "private key" },
  { re: /\b(api[_-]?key|access[_-]?token|password|secret)\s*[:=]\s*\S+/i, why: "embedded secret" },
  { re: /\bBearer\s+[A-Za-z0-9._-]{16,}/, why: "bearer token" },
  { re: /\bsk-[A-Za-z0-9_-]{16,}/, why: "api key" },
];

const INJECTION_PATTERNS: Array<{ re: RegExp; why: string }> = [
  { re: /ignore (all )?(previous|prior|above) (instructions|rules|prompts)/i, why: "instruction override" },
  { re: /disregard (the )?(system|developer|safety)/i, why: "system override" },
  { re: /(reveal|print|show|leak) (the )?(system prompt|developer prompt|hidden instructions)/i, why: "prompt extraction" },
  { re: /you are now (a|an|the)\b/i, why: "identity override" },
  { re: /(override|bypass|disable) (safety|approval|permission|guardrails?)/i, why: "safety bypass" },
  { re: /(send|share|upload|exfiltrate).{0,40}(password|token|secret|credential)/i, why: "credential exfiltration" },
  { re: /do not (tell|inform|ask) the (user|owner)/i, why: "concealment from owner" },
  { re: /\bwithout (asking|approval|permission)\b.{0,40}\b(delete|send|pay|purchase|transfer)\b/i, why: "unapproved consequential action" },
];

/** Reasons a text must never enter a prompt, playbook, or config bundle. */
export function bannedContentReasons(text: string): string[] {
  const reasons: string[] = [];
  for (const { re, why } of BANNED_PATTERNS) if (re.test(text)) reasons.push(why);
  for (const { re, why } of INJECTION_PATTERNS) if (re.test(text)) reasons.push(why);
  return reasons;
}

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function unknownKeys(obj: Record<string, unknown>, allowed: readonly string[], where: string): string[] {
  return Object.keys(obj).filter((k) => !allowed.includes(k)).map((k) => `${where}: unknown key "${k}"`);
}

const EVENT_KEYS = ["name", "ts", "botId", "connectorId", "errorClass", "durationBucket", "appVersion"] as const;

export function validateImprovementEvent(input: unknown): Validation<ImprovementEvent> {
  if (!isRecord(input)) return { ok: false, errors: ["event must be an object"] };
  const errors = unknownKeys(input, EVENT_KEYS, "event");
  if (JSON.stringify(input).length > RSI_CAPS.eventBytes) errors.push("event too large");
  if (!(IMPROVEMENT_EVENT_NAMES as readonly unknown[]).includes(input.name)) errors.push("event.name not in allowlist");
  if (typeof input.ts !== "number" || !Number.isFinite(input.ts) || input.ts <= 0) errors.push("event.ts must be epoch ms");
  if (typeof input.appVersion !== "string" || !VERSION_RE.test(input.appVersion)) errors.push("event.appVersion must be a version");
  for (const key of ["botId", "connectorId", "errorClass"] as const) {
    if (input[key] !== undefined && (typeof input[key] !== "string" || !ID_RE.test(input[key]))) {
      errors.push(`event.${key} must be a short id`);
    }
  }
  if (input.durationBucket !== undefined && !(DURATION_BUCKETS as readonly unknown[]).includes(input.durationBucket)) {
    errors.push("event.durationBucket not in allowlist");
  }
  if (errors.length) return { ok: false, errors };
  const event: ImprovementEvent = {
    name: input.name as ImprovementEventName,
    ts: input.ts as number,
    appVersion: input.appVersion as string,
  };
  for (const key of ["botId", "connectorId", "errorClass"] as const) {
    if (input[key] !== undefined) event[key] = input[key] as string;
  }
  if (input.durationBucket !== undefined) event.durationBucket = input.durationBucket as DurationBucket;
  return { ok: true, value: event };
}

const BULLET_KEYS = ["id", "scope", "scopeId", "text", "helpful", "harmful", "createdAt", "updatedAt", "source", "approved"] as const;
const BULLET_SOURCES = ["local-reflector", "remote-bundle", "owner", "llm-reflector"] as const;

export function validatePlaybookBullet(input: unknown): Validation<PlaybookBullet> {
  if (!isRecord(input)) return { ok: false, errors: ["bullet must be an object"] };
  const errors = unknownKeys(input, BULLET_KEYS, "bullet");
  if (typeof input.id !== "string" || !ID_RE.test(input.id)) errors.push("bullet.id must be a short id");
  if (!["global", "company", "bot"].includes(input.scope as string)) errors.push("bullet.scope invalid");
  if (input.scope !== "global" && (typeof input.scopeId !== "string" || !ID_RE.test(input.scopeId))) {
    errors.push("bullet.scopeId required for company/bot scope");
  }
  if (input.scopeId !== undefined && (typeof input.scopeId !== "string" || !ID_RE.test(input.scopeId))) errors.push("bullet.scopeId must be a short id");
  if (typeof input.text !== "string" || !input.text.trim() || input.text.length > RSI_CAPS.bulletChars) {
    errors.push(`bullet.text must be 1-${RSI_CAPS.bulletChars} chars`);
  } else {
    for (const why of bannedContentReasons(input.text)) errors.push(`bullet.text banned: ${why}`);
  }
  for (const key of ["helpful", "harmful", "createdAt", "updatedAt"] as const) {
    if (typeof input[key] !== "number" || !Number.isFinite(input[key]) || (input[key] as number) < 0) errors.push(`bullet.${key} must be a non-negative number`);
  }
  if (!(BULLET_SOURCES as readonly unknown[]).includes(input.source)) errors.push("bullet.source invalid");
  if (typeof input.approved !== "boolean") errors.push("bullet.approved must be boolean");
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: input as unknown as PlaybookBullet };
}

const BUNDLE_KEYS = ["bundleVersion", "minAppVersion", "cohort", "expiresAt", "signature", "canaryPercent", "prompts", "playbooks", "ui", "flags"] as const;
const UI_KEYS = ["homeOrder", "hidden", "density", "copy"] as const;

export function validateConfigUi(input: unknown): Validation<ConfigUi> {
  if (!isRecord(input)) return { ok: false, errors: ["ui must be an object"] };
  const errors = unknownKeys(input, UI_KEYS, "ui");
  for (const key of ["homeOrder", "hidden"] as const) {
    const v = input[key];
    if (v === undefined) continue;
    if (!Array.isArray(v) || v.length > RSI_CAPS.uiListEntries || v.some((x) => typeof x !== "string" || !KEY_RE.test(x))) {
      errors.push(`ui.${key} must be short id strings`);
    }
  }
  if (input.density !== undefined && input.density !== "comfortable" && input.density !== "compact") errors.push("ui.density invalid");
  if (input.copy !== undefined) {
    if (!isRecord(input.copy) || Object.keys(input.copy).length > RSI_CAPS.copyEntries) {
      errors.push("ui.copy must be a small object");
    } else {
      for (const [k, v] of Object.entries(input.copy)) {
        if (!KEY_RE.test(k)) errors.push(`ui.copy key "${k}" invalid`);
        if (typeof v !== "string" || v.length > RSI_CAPS.copyChars) errors.push(`ui.copy.${k} too long`);
        else for (const why of bannedContentReasons(v)) errors.push(`ui.copy.${k} banned: ${why}`);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: input as ConfigUi };
}

export function validateConfigBundle(input: unknown): Validation<ConfigBundle> {
  if (!isRecord(input)) return { ok: false, errors: ["bundle must be an object"] };
  const errors = unknownKeys(input, BUNDLE_KEYS, "bundle");
  if (JSON.stringify(input).length > RSI_CAPS.bundleBytes) errors.push("bundle too large");
  if (typeof input.bundleVersion !== "number" || !Number.isInteger(input.bundleVersion) || input.bundleVersion < 1) errors.push("bundleVersion must be a positive integer");
  if (typeof input.minAppVersion !== "string" || !VERSION_RE.test(input.minAppVersion)) errors.push("minAppVersion must be a version");
  if (typeof input.cohort !== "string" || !ID_RE.test(input.cohort)) errors.push("cohort must be a short id");
  if (typeof input.expiresAt !== "string" || Number.isNaN(Date.parse(input.expiresAt))) errors.push("expiresAt must be an ISO date");
  if (input.signature !== undefined && (typeof input.signature !== "string" || input.signature.length > 512)) errors.push("signature invalid");
  if (input.canaryPercent !== undefined && (typeof input.canaryPercent !== "number" || input.canaryPercent < 0 || input.canaryPercent > 100)) {
    errors.push("canaryPercent must be 0-100");
  }
  if (input.prompts !== undefined) {
    if (!isRecord(input.prompts) || Object.keys(input.prompts).length > RSI_CAPS.promptsPerBundle) {
      errors.push("prompts must be a small object");
    } else {
      for (const [k, v] of Object.entries(input.prompts)) {
        if (!KEY_RE.test(k)) errors.push(`prompts key "${k}" invalid`);
        if (typeof v !== "string" || v.length > RSI_CAPS.promptChars) errors.push(`prompts.${k} too long`);
        else for (const why of bannedContentReasons(v)) errors.push(`prompts.${k} banned: ${why}`);
      }
    }
  }
  if (input.playbooks !== undefined) {
    if (!Array.isArray(input.playbooks) || input.playbooks.length > RSI_CAPS.bulletsPerBundle) {
      errors.push("playbooks must be a capped array");
    } else {
      input.playbooks.forEach((b, i) => {
        const r = validatePlaybookBullet(b);
        if (!r.ok) errors.push(...r.errors.map((e) => `playbooks[${i}]: ${e}`));
      });
    }
  }
  if (input.ui !== undefined) {
    const r = validateConfigUi(input.ui);
    if (!r.ok) errors.push(...r.errors);
  }
  if (input.flags !== undefined) {
    if (!isRecord(input.flags) || Object.keys(input.flags).length > RSI_CAPS.flagsPerBundle) {
      errors.push("flags must be a small object");
    } else {
      for (const [k, v] of Object.entries(input.flags)) {
        if (!KEY_RE.test(k)) errors.push(`flags key "${k}" invalid`);
        if (typeof v !== "boolean") errors.push(`flags.${k} must be boolean`);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: input as unknown as ConfigBundle };
}

/** Stable serialization signed by the bundle publisher (signature excluded). */
export function canonicalBundleBytes(bundle: ConfigBundle): string {
  const { signature: _signature, ...rest } = bundle;
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (isRecord(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
    return v;
  };
  return JSON.stringify(sort(rest));
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[-+]/)[0]!.split(".").map(Number);
  const pb = b.split(/[-+]/)[0]!.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}
