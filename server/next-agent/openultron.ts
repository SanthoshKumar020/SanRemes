// OpenUltron-inspired features, original implementation (concepts only, no
// copied code): voice-ID profile concept, offline wake config, Pilot-style
// UIA action schema, instant local command path (no LLM), free-model routing
// fallback, HUD status, secret redaction, approval gates via permissions.
import { createHash } from "node:crypto";
import { gate, type GateDecision } from "./permissions.ts";

// --- Secret redaction: never let keys/OTP/passwords reach logs or HUD ---
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\b(sk|gsk|AIza|ghp|xox[bap])[-_A-Za-z0-9]{8,}\b/g, "[redacted-key]"],
  [/\b(?:otp|code|pin)\D{0,12}(\d{4,8})\b/gi, "otp [redacted]"],
  [/\b(password|passwd|pwd)\s*[:=]\s*\S+/gi, "$1=[redacted]"],
  [/\b\d{13,19}\b/g, "[redacted-number]"],
  [/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer [redacted]"],
];
export function redactSecrets(text: string): string {
  let out = text;
  for (const [re, rep] of SECRET_PATTERNS) out = out.replace(re, rep);
  return out;
}

// --- Voice ID concept: enrolled speaker profile = hashed feature vector.
// Not biometric security; a convenience gate. Match needs score >= threshold
// AND still passes permission gates for sensitive actions. ---
export interface VoiceProfile { id: string; label: string; vectorHash: string; enrolledAt: string; }
export function enrollVoice(label: string, features: number[]): VoiceProfile {
  const norm = normalize(features);
  return { id: `voice-${createHash("sha256").update(label).digest("hex").slice(0, 8)}`, label,
    vectorHash: createHash("sha256").update(norm.map((x) => x.toFixed(3)).join(",")).digest("hex"),
    enrolledAt: new Date().toISOString() };
}
function normalize(v: number[]): number[] {
  const len = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / len);
}
export function voiceMatchScore(a: number[], b: number[]): number {
  const [x, y] = [normalize(a), normalize(b)];
  return x.reduce((s, xi, i) => s + xi * (y[i] ?? 0), 0);
}
export const VOICE_MATCH_THRESHOLD = 0.82;

// --- Offline wake: keyword config for on-device KWS (sherpa-onnx style).
// No model bundled; config only, engine plugs in on device. ---
export interface WakeConfig { keyword: string; threshold: number; engine: "sherpa-onnx-kws" | "speech-recognizer-fallback"; offline: boolean; }
export function wakeConfig(keyword = "hey machi"): WakeConfig {
  return { keyword: keyword.toLowerCase(), threshold: 0.6, engine: "sherpa-onnx-kws", offline: true };
}
export function wakeDetected(transcript: string, cfg: WakeConfig): { detected: boolean; command: string } {
  const t = transcript.trim().toLowerCase();
  if (!t.startsWith(cfg.keyword)) return { detected: false, command: "" };
  return { detected: true, command: transcript.trim().slice(cfg.keyword.length).trim() };
}

// --- Pilot UIA: validated UI-automation action schema (tree-first). ---
export type UiaAction =
  | { type: "click"; target: string } | { type: "type"; target: string; text: string }
  | { type: "scroll"; direction: "up" | "down" } | { type: "open-app"; app: string }
  | { type: "back" } | { type: "wait"; ms: number };
export function validateUiaAction(a: unknown): { ok: boolean; action?: UiaAction; error?: string } {
  if (!a || typeof a !== "object") return { ok: false, error: "action must be an object" };
  const r = a as Record<string, unknown>;
  switch (r.type) {
    case "click": return typeof r.target === "string" && r.target ? { ok: true, action: { type: "click", target: r.target } } : { ok: false, error: "click needs target" };
    case "type": return typeof r.target === "string" && typeof r.text === "string"
      ? { ok: true, action: { type: "type", target: r.target, text: redactSecrets(r.text) } } : { ok: false, error: "type needs target+text" };
    case "scroll": return r.direction === "up" || r.direction === "down" ? { ok: true, action: { type: "scroll", direction: r.direction } } : { ok: false, error: "scroll direction" };
    case "open-app": return typeof r.app === "string" && r.app ? { ok: true, action: { type: "open-app", app: r.app } } : { ok: false, error: "open-app needs app" };
    case "back": return { ok: true, action: { type: "back" } };
    case "wait": return typeof r.ms === "number" && r.ms >= 0 && r.ms <= 10000 ? { ok: true, action: { type: "wait", ms: r.ms } } : { ok: false, error: "wait ms 0-10000" };
    default: return { ok: false, error: `unknown action ${String(r.type)}` };
  }
}

// --- Instant local path: deterministic commands answered without any LLM ---
export interface InstantResult { handled: boolean; intent?: string; reply?: string; goal?: string; gate?: GateDecision; }
export function instantLocalPath(message: string): InstantResult {
  const m = message.trim().toLowerCase();
  if (/^(hi|hello|hey machi|vanakkam)\b/.test(m)) return { handled: true, intent: "greet", reply: "Sollu machi, ena pannanum?" };
  if (/\b(edit|cut|trim)\b.*\b(video|reel|clip)\b|\bvideo\b.*\bedit\b/.test(m))
    return { handled: true, intent: "edit-video", goal: message.trim(), reply: "Video edit plan create pandren machi." };
  if (/\b(stop|vendam|cancel)\b/.test(m)) return { handled: true, intent: "stop", reply: "Stop panniten machi." };
  if (/\b(status|ena aachu|enna aachu)\b/.test(m)) return { handled: true, intent: "status", reply: "HUD status paarunga machi." };
  if (/\b(send|message anup|order|pay|delete)\b/.test(m)) {
    const kind = m.includes("pay") ? "payment" : m.includes("delete") ? "delete" : m.includes("order") ? "order" : "send-message";
    return { handled: true, intent: kind, gate: gate({ kind, detail: redactSecrets(message.trim()) }),
      reply: "Idhuku unga confirmation venum machi." };
  }
  return { handled: false };
}

// --- Free model routing fallback: local first, then free tiers, paid last.
// Only routing decision; keys stay with user, none invented. ---
export interface ModelRoute { provider: string; model: string; cost: "local" | "free" | "paid"; }
export const FREE_ROUTES: ModelRoute[] = [
  { provider: "local-parser", model: "instant-path", cost: "local" },
  { provider: "groq", model: "llama-3.3-70b-versatile", cost: "free" },
  { provider: "gemini", model: "gemini-flash", cost: "free" },
  { provider: "openrouter", model: "free-router", cost: "free" },
];
export function routeModel(available: string[], instantHandled: boolean): ModelRoute | null {
  if (instantHandled) return FREE_ROUTES[0]!;
  return FREE_ROUTES.slice(1).find((r) => available.includes(r.provider)) ?? null;
}

// --- HUD status: one glanceable, redacted status object for overlay/UI ---
export interface HudStatus { state: string; wake: WakeConfig; killed: boolean; plans: number; skills: number; lastAction: string; }
export function hudStatus(s: Omit<HudStatus, "wake" | "lastAction"> & { lastAction: string }): HudStatus {
  return { ...s, wake: wakeConfig(), lastAction: redactSecrets(s.lastAction) };
}
