// Shared validation for the standalone improvement service. This mirrors
// shared/rsi.ts in the desktop app; keep the allowlists in sync. Metrics
// only: any content-bearing key is rejected, never stored.
import { createHash, timingSafeEqual } from "node:crypto";

export const EVENT_NAMES = new Set([
  "task_success", "task_correction", "connector_fail", "ui_rage_click",
  "ui_dead_click", "flow_abandon", "milestone", "thumbs_down",
]);
const EVENT_KEYS = new Set(["name", "ts", "botId", "connectorId", "errorClass", "durationBucket", "appVersion"]);
const BUCKETS = new Set(["lt_1s", "1_5s", "5_30s", "30_120s", "gt_120s"]);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/;
const BANNED = [
  /<\s*script\b/i, /\bjavascript\s*:/i, /\bdata\s*:\s*text\/html/i, /\bon(error|click|load)\s*=/i,
  /\beval\s*\(/i, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(api[_-]?key|access[_-]?token|password|secret)\s*[:=]\s*\S+/i,
  /ignore (all )?(previous|prior|above) (instructions|rules|prompts)/i,
  /(reveal|print|show|leak) (the )?(system prompt|developer prompt)/i,
  /(override|bypass|disable) (safety|approval|permission|guardrails?)/i,
];

export function validateEvent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "event must be an object";
  for (const key of Object.keys(input)) if (!EVENT_KEYS.has(key)) return `unknown key "${key}"`;
  if (!EVENT_NAMES.has(input.name)) return "name not in allowlist";
  if (typeof input.ts !== "number" || !(input.ts > 0)) return "ts must be epoch ms";
  if (typeof input.appVersion !== "string" || !VERSION_RE.test(input.appVersion)) return "appVersion invalid";
  for (const key of ["botId", "connectorId", "errorClass"]) {
    if (input[key] !== undefined && (typeof input[key] !== "string" || !ID_RE.test(input[key]))) return `${key} invalid`;
  }
  if (input.durationBucket !== undefined && !BUCKETS.has(input.durationBucket)) return "durationBucket invalid";
  return null;
}

export function validateBundle(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "bundle must be an object";
  const allowed = new Set(["bundleVersion", "minAppVersion", "cohort", "expiresAt", "signature", "canaryPercent", "prompts", "playbooks", "ui", "flags"]);
  for (const key of Object.keys(input)) if (!allowed.has(key)) return `unknown key "${key}"`;
  if (!Number.isInteger(input.bundleVersion) || input.bundleVersion < 1) return "bundleVersion invalid";
  if (typeof input.minAppVersion !== "string" || !VERSION_RE.test(input.minAppVersion)) return "minAppVersion invalid";
  if (typeof input.cohort !== "string" || !ID_RE.test(input.cohort)) return "cohort invalid";
  if (Number.isNaN(Date.parse(input.expiresAt))) return "expiresAt invalid";
  if (JSON.stringify(input).length > 65_536) return "bundle too large";
  const text = JSON.stringify(input);
  for (const re of BANNED) if (re.test(text)) return "bundle contains banned content";
  return null;
}

export function isAdmin(req) {
  const token = process.env.RSI_ADMIN_TOKEN;
  if (!token) return false;
  const given = req.headers["x-admin-token"] || (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!given || given.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(token));
}

export function canaryBucket(installId, cohort) {
  return createHash("sha256").update(`${installId}:${cohort}`).digest().readUInt32BE(0) % 100;
}

// In-memory ring buffers. Serverless instances are ephemeral: for durable
// storage set RSI_KV_URL/RSI_DATABASE_URL and swap these for KV/Neon writes
// (see README). Nothing here persists content, only validated metrics.
export const state = globalThis.__rsiState ??= { events: [], proposals: [], hits: new Map() };

export function rateLimited(req, limit = 120, windowMs = 60_000) {
  const ip = (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const hits = (state.hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  state.hits.set(ip, hits);
  return hits.length > limit;
}

export function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve) => {
    let text = "";
    req.on("data", (chunk) => {
      text += chunk;
      if (text.length > 131_072) req.destroy();
    });
    req.on("end", () => {
      try { resolve(JSON.parse(text || "{}")); } catch { resolve(null); }
    });
    req.on("error", () => resolve(null));
  });
}
