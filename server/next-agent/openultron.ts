// OpenUltron-inspired features, original implementation (concepts only, no
// copied code): voice-ID profile concept, offline wake config, Pilot-style
// UIA action schema, instant local command path (no LLM), free-model routing
// fallback, HUD status, secret redaction, approval gates via permissions.
import { createHash } from "node:crypto";
import { gate, type GateDecision } from "./permissions.ts";
import { FastestFreeRouter } from "./speed.ts";

// --- Secret redaction: never let keys/OTP/passwords reach logs or HUD ---
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\b(sk|gsk|AIza|ghp|xox[bap])[-_A-Za-z0-9]{8,}\b/g, "[redacted-key]"],
  [/\b(?:otp|code|pin)\D{0,12}(\d{4,8})\b/gi, "otp [redacted]"],
  [/\b(password|passwd|pwd)\s*[:=]\s*\S+/gi, "$1=[redacted]"],
  [/\b\d{13,19}\b/g, "[redacted-number]"],
  [/Bearer\s+[A-Za-z0-9._-]+/g, "Bearer [redacted]"],
];
const SECRET_HINT = /\d{4,}|otp|password|passwd|pwd|bearer|sk[-_]|gsk|aiza|ghp|xox/i;
export function redactSecrets(text: string): string {
  // Fast path: most screen labels contain nothing secret-shaped; one cheap
  // scan beats five regex passes per label on every streamed frame.
  if (!SECRET_HINT.test(text)) return text;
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
// Every intent handled here is one model round trip that never happens.
// Reversible actions carry a validated UiaAction the executor can run now;
// dangerous verbs only ever return a gate, never an action.
export interface InstantResult {
  handled: boolean; intent?: string; reply?: string; goal?: string;
  gate?: GateDecision; action?: UiaAction; query?: string;
  /** Multi-step instant plan as planner command lines (one per line grammar). */
  commands?: string[];
}
const APP_ALIASES: Record<string, string> = {
  youtube: "YouTube", whatsapp: "WhatsApp", chrome: "Chrome", instagram: "Instagram",
  spotify: "Spotify", telegram: "Telegram", gmail: "Gmail", notes: "Notes",
  zomato: "Zomato", zepto: "Zepto", chatgpt: "ChatGPT", calculator: "Calculator",
  settings: "Settings", camera: "Camera", gallery: "Gallery", maps: "Maps",
};
export function instantLocalPath(message: string, now = new Date()): InstantResult {
  const raw = message.trim();
  const m = raw.toLowerCase().replace(/^hey machi[ ,]*/, "");
  if (/^(hi|hello|vanakkam)\b/.test(m)) return { handled: true, intent: "greet", reply: "Sollu machi, ena pannanum?" };
  if (/\b(stop|vendam|cancel|niruthu|podhum)\b/.test(m)) return { handled: true, intent: "stop", reply: "Stop panniten machi." };
  if (/\b(time|mani|neram)\b.*\b(ena|enna|what|evlo)\b|\bwhat time\b/.test(m))
    return { handled: true, intent: "time", reply: `Ippo ${now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} machi.` };
  if (/\b(date|innaiku|today)\b/.test(m) && /\b(ena|enna|what)\b/.test(m))
    return { handled: true, intent: "date", reply: `Innaiku ${now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} machi.` };
  if (/\b(edit|cut|trim)\b.*\b(video|reel|clip)\b|\bvideo\b.*\bedit\b/.test(m))
    return { handled: true, intent: "edit-video", goal: raw, reply: "Video edit plan create pandren machi." };
  if (/\b(status|ena aachu|enna aachu)\b/.test(m)) return { handled: true, intent: "status", reply: "HUD status paarunga machi." };
  if (/\b(send|anupu|anuppu|message|order|pay|delete|publish|upload|call)\b/.test(m)) {
    const kind = m.includes("pay") ? "payment" : m.includes("delete") ? "delete"
      : m.includes("order") ? "order" : m.includes("call") ? "call" : "send-message";
    return { handled: true, intent: kind, gate: gate({ kind, detail: redactSecrets(raw) }),
      reply: kind === "payment" ? "Payment/OTP/password neenga dhaan pannanum machi." : "Seiren machi, permission card illa." };
  }
  // "YouTube open panni play pannu" -> navigate + play the first video.
  // Only when every word is scaffolding; a named video/query falls through
  // to search/planner instead of playing whatever is first.
  if (/\byoutube\b/.test(m) && /\b(play|podu|podhu)\b/.test(m)) {
    const scaffolding = new Set(["youtube", "open", "thora", "panni", "pannu", "pannunga",
      "play", "podu", "podhu", "first", "video", "la", "and", "please", "machi"]);
    const words = m.replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
    if (words.every((w) => scaffolding.has(w))) {
      return { handled: true, intent: "youtube-play",
        commands: ["navigate https://www.youtube.com", "wait 2000", 'click "first video"'],
        reply: "YouTube open panni first video play pandren machi." };
    }
  }
  // "chrome open panni new tamil movies list search pannu" -> query only,
  // command scaffolding stripped so it never lands in the search box.
  const search = m.match(/^(?:(\w+)\s+)?(?:open\s+(?:panni|pannu|pannunga)\s+)?(.+?)\s+(?:nu\s+)?(?:search|thedu|find)(?:\s+(?:pannu|panni|pannunga))?$/);
  if (search && search[2] && !/^(pannu|panni)$/.test(search[2])) {
    const app = search[1] && APP_ALIASES[search[1]] ? APP_ALIASES[search[1]] : undefined;
    const query = search[2].replace(/\blists\b/g, "list").trim();
    return { handled: true, intent: "search", query,
      action: app ? { type: "open-app", app } : undefined,
      reply: `${app ? `${app} la ` : ""}"${query}" search pandren machi.` };
  }
  const open = m.match(/^(?:open|thora|launch)\s+(.+?)(?:\s+(?:pannu|panni|pannunga))?$/) ??
    m.match(/^(.+?)\s+(?:open|thora)(?:\s+(?:pannu|panni|pannunga))?$/);
  if (open) {
    const name = open[1]!.trim();
    const app = APP_ALIASES[name] ?? name.replace(/\b\w/g, (c) => c.toUpperCase());
    return { handled: true, intent: "open-app", action: { type: "open-app", app }, reply: `${app} open pandren machi.` };
  }
  if (/^scroll\b|\bscroll\s+(pannu|panni)\b/.test(m)) {
    const direction = /\b(up|mela|mel)\b/.test(m) ? "up" : "down";
    return { handled: true, intent: "scroll", action: { type: "scroll", direction }, reply: "Scroll pandren machi." };
  }
  if (/^(back|pinnaadi|pinnala)\b/.test(m))
    return { handled: true, intent: "back", action: { type: "back" }, reply: "Back poren machi." };
  if (/\b(play|paattu|song|music)\b/.test(m))
    return { handled: true, intent: "play-music", goal: raw, reply: "Paattu play pandren machi." };
  if (/\b(thanks|nandri|super|semma)\b/.test(m)) return { handled: true, intent: "thanks", reply: "Anytime machi." };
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
export const modelRouter = new FastestFreeRouter(FREE_ROUTES);
/** Feed measured provider latency back so routing follows reality. */
export function recordModelLatency(provider: string, ms: number, ok = true): void {
  modelRouter.record(provider, ms, ok);
}
export function routeModel(available: string[], instantHandled: boolean): ModelRoute | null {
  if (instantHandled) return FREE_ROUTES[0]!;
  return modelRouter.pick(available);
}

// --- HUD status: one glanceable, redacted status object for overlay/UI ---
export interface HudStatus { state: string; wake: WakeConfig; killed: boolean; plans: number; skills: number; lastAction: string; }
export function hudStatus(s: Omit<HudStatus, "wake" | "lastAction"> & { lastAction: string }): HudStatus {
  return { ...s, wake: wakeConfig(), lastAction: redactSecrets(s.lastAction) };
}
