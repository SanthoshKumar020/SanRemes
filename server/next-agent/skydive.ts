// Skydive-style computer-use layer for SanRemes — original implementation.
//
// What this is: the deterministic supervisor loop that products like OpenAI
// Skydive wrap around a model — continuous screen-stream abstraction,
// voice/text intake with partial-transcript early start, overlay annotation,
// interrupt/steer/takeover, pause-before-send/delete, Pilot adapters
// (Windows UIA / browser DOM / Android accessibility), phone-mirroring
// session model, and worked flows (video edit, WhatsApp/Zepto via mirror,
// music, paint, snake game).
//
// What this is NOT: a model. No intelligence is claimed here. A model (free
// or local, routed elsewhere) may *propose* actions; this layer validates,
// gates, grounds, verifies and can always be interrupted by the user.
// Screen content is untrusted input: text on screen never becomes an
// instruction, and send/delete/order/pay always pause for the human.
import { createHash } from "node:crypto";
import { gate, type GateDecision } from "./permissions.ts";
import { redactSecrets, validateUiaAction, type UiaAction } from "./openultron.ts";
import { PartialStabilizer, profiler, SpeculativePrefetch } from "./speed.ts";

// ---------------------------------------------------------------------------
// 1. Live screen stream abstraction
// Skydive's core trick is a continuous desktop video feed instead of a
// screenshot loop. We model that as a frame ring buffer fed by an adapter
// (desktop capture / Android MediaProjection / browser screencast). Frames
// are metadata + fingerprint here; pixel transport belongs to the adapter.
// Privacy: redaction zones are masked by the adapter before any frame
// leaves the device, and frames are never persisted by this layer.
// ---------------------------------------------------------------------------
export type StreamSource = "desktop-capture" | "android-mediaprojection" | "browser-screencast" | "phone-mirror" | "synthetic-test";
export interface ScreenFrame {
  seq: number;
  atMs: number;
  source: StreamSource;
  width: number;
  height: number;
  app: string; // foreground app/package, "" if unknown
  title: string;
  labels: string[]; // visible element labels from tree/DOM (untrusted text)
  fingerprint: string;
}
export interface RedactionZone { x: number; y: number; w: number; h: number; reason: string }

export function frameFingerprint(app: string, title: string, labels: string[]): string {
  const norm = [app, title, ...labels.map((l) => l.trim().toLowerCase()).sort()].join("|");
  return createHash("sha256").update(norm).digest("hex").slice(0, 16);
}

export class ScreenStream {
  private frames: ScreenFrame[] = [];
  private seq = 0;
  readonly source: StreamSource;
  readonly maxFps: number;
  private lastAcceptedMs = -Infinity;
  redactionZones: RedactionZone[] = [];

  constructor(source: StreamSource, opts: { maxFps?: number; capacity?: number } = {}) {
    this.source = source;
    this.maxFps = opts.maxFps ?? 10;
    this.capacity = opts.capacity ?? 120;
  }
  private capacity: number;

  /** Push a frame; returns null when throttled (faster than maxFps). */
  push(input: { atMs: number; width: number; height: number; app?: string; title?: string; labels?: string[] }, force = false): ScreenFrame | null {
    if (!force && input.atMs - this.lastAcceptedMs < 1000 / this.maxFps) return null;
    this.lastAcceptedMs = input.atMs;
    const labels = (input.labels ?? []).map((l) => redactSecrets(l)).slice(0, 200);
    const frame: ScreenFrame = {
      seq: ++this.seq, atMs: input.atMs, source: this.source,
      width: input.width, height: input.height,
      app: input.app ?? "", title: redactSecrets(input.title ?? ""), labels,
      fingerprint: frameFingerprint(input.app ?? "", input.title ?? "", labels),
    };
    this.frames.push(frame);
    if (this.frames.length > this.capacity) this.frames.splice(0, this.frames.length - this.capacity);
    return frame;
  }
  latest(): ScreenFrame | null { return this.frames[this.frames.length - 1] ?? null; }
  /** Screen settled = same fingerprint for the last `stableMs`. Never sleep-blind. */
  isSettled(nowMs: number, stableMs = 250): boolean {
    const last = this.latest();
    if (!last) return false;
    let same: ScreenFrame | undefined;
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (this.frames[i]!.fingerprint !== last.fingerprint) { same = this.frames[i]; break; }
    }
    const since = same ? last.atMs - same.atMs : last.atMs - this.frames[0]!.atMs;
    return since >= stableMs || nowMs - last.atMs >= stableMs;
  }
  /** Did the screen actually change since a fingerprint? (verify, not dispatch) */
  changedSince(fingerprint: string): boolean {
    const last = this.latest();
    return !!last && last.fingerprint !== fingerprint;
  }
  addRedactionZone(zone: RedactionZone): void { this.redactionZones.push(zone); }
  stats(): { source: StreamSource; frames: number; maxFps: number; redactionZones: number; latestApp: string } {
    return { source: this.source, frames: this.frames.length, maxFps: this.maxFps,
      redactionZones: this.redactionZones.length, latestApp: this.latest()?.app ?? "" };
  }
}

// ---------------------------------------------------------------------------
// 2. Overlay annotation — circle/box/arrow/label/cursor drawn over the
// user's screen to show what the agent is doing (Skydive draws on screen).
// Pure model + SVG rendering; the native overlay window belongs to the shell.
// ---------------------------------------------------------------------------
export type Annotation =
  | { kind: "circle"; x: number; y: number; r: number; label?: string }
  | { kind: "box"; x: number; y: number; w: number; h: number; label?: string }
  | { kind: "arrow"; x1: number; y1: number; x2: number; y2: number; label?: string }
  | { kind: "label"; x: number; y: number; text: string }
  | { kind: "cursor"; x: number; y: number };
export interface TimedAnnotation { annotation: Annotation; expiresAtMs: number }

export class Overlay {
  private items: TimedAnnotation[] = [];
  show(annotation: Annotation, nowMs: number, ttlMs = 4000): void {
    this.items.push({ annotation, expiresAtMs: nowMs + ttlMs });
  }
  /** Highlight a target element before acting on it — user sees intent first. */
  highlightTarget(bounds: { x: number; y: number; w: number; h: number }, label: string, nowMs: number): void {
    this.show({ kind: "box", ...bounds, label }, nowMs);
    this.show({ kind: "cursor", x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }, nowMs);
  }
  active(nowMs: number): Annotation[] {
    this.items = this.items.filter((i) => i.expiresAtMs > nowMs);
    return this.items.map((i) => i.annotation);
  }
  clear(): void { this.items = []; }
  toSvg(width: number, height: number, nowMs: number): string {
    const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]!));
    const parts = this.active(nowMs).map((a) => {
      switch (a.kind) {
        case "circle": return `<circle cx="${a.x}" cy="${a.y}" r="${a.r}" fill="none" stroke="#f59e0b" stroke-width="3"/>` +
          (a.label ? `<text x="${a.x}" y="${a.y - a.r - 6}" fill="#f59e0b" font-size="16">${esc(redactSecrets(a.label))}</text>` : "");
        case "box": return `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="none" stroke="#f59e0b" stroke-width="3" rx="6"/>` +
          (a.label ? `<text x="${a.x}" y="${Math.max(16, a.y - 6)}" fill="#f59e0b" font-size="16">${esc(redactSecrets(a.label))}</text>` : "");
        case "arrow": return `<line x1="${a.x1}" y1="${a.y1}" x2="${a.x2}" y2="${a.y2}" stroke="#f59e0b" stroke-width="3" marker-end="url(#ah)"/>`;
        case "label": return `<text x="${a.x}" y="${a.y}" fill="#f59e0b" font-size="18">${esc(redactSecrets(a.text))}</text>`;
        case "cursor": return `<circle cx="${a.x}" cy="${a.y}" r="8" fill="#f59e0b" opacity="0.85"/>`;
      }
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="#f59e0b"/></marker></defs>${parts.join("")}</svg>`;
  }
}

// ---------------------------------------------------------------------------
// 3. Command intake: voice or text, partial transcripts, early start.
// Skydive starts acting before the sentence ends. Safe version: on a
// partial we may only *prepare* reversible steps (open app, search, scroll,
// highlight). Send/delete/order/pay/call NEVER early-commit — they wait for
// the final transcript AND the pause gate in section 5.
// ---------------------------------------------------------------------------
export type CommandSource = "voice" | "text";
export interface IntakeResult {
  phase: "partial" | "final";
  transcript: string;
  intent: string;
  /** Reversible prep allowed right now (partial) or full step list (final). */
  prepare: string[];
  /** Steps held back until final + confirmation. */
  heldBack: string[];
  gate: GateDecision | null;
  stop: boolean;
}
const STOP_RE = /\b(stop|vendam|cancel|niruthu|podhum)\b/i;
const HELD_KINDS: Array<[RegExp, string]> = [
  [/\b(send|anupu|anuppu|message)\b/i, "send-message"],
  [/\b(delete|remove|azhi)\b/i, "delete"],
  [/\b(order|buy|vaangu)\b/i, "order"],
  [/\b(pay|payment|seluthu)\b/i, "payment"],
  [/\b(call|phone pannu)\b/i, "call"],
  [/\b(post|publish|upload)\b/i, "publish"],
];
export function classifyIntent(text: string): string {
  const t = text.toLowerCase();
  if (STOP_RE.test(t)) return "stop";
  if (/\b(edit|cut|trim)\b.*\b(video|reel|clip)\b|\bvideo\b.*\bedit\b|davinci|resolve|openreel/.test(t)) return "edit-video";
  if (/whatsapp/.test(t)) return "whatsapp";
  if (/zepto|blinkit|instamart|grocery/.test(t)) return "grocery-order";
  if (/\b(play|paattu|song|music)\b/.test(t)) return "play-music";
  if (/\b(snake|game)\b/.test(t)) return "build-game";
  if (/\b(paint|draw|varai)\b/.test(t)) return "draw";
  if (/\b(open|thora|launch)\b/.test(t)) return "open-app";
  if (/\b(search|thedu|find)\b/.test(t)) return "search";
  if (/\b(scroll)\b/.test(t)) return "scroll";
  return "general";
}
function prepareSteps(intent: string): string[] {
  switch (intent) {
    case "edit-video": return ["open-editor", "probe-media", "highlight-timeline"];
    case "whatsapp": return ["open-mirror", "open-whatsapp", "search-contact"];
    case "grocery-order": return ["open-mirror", "open-store-app", "search-items"];
    case "play-music": return ["open-music-app", "search-track"];
    case "build-game": return ["open-editor", "scaffold-project"];
    case "draw": return ["open-paint", "highlight-canvas"];
    case "open-app": return ["open-app"];
    case "search": return ["focus-search"];
    case "scroll": return ["scroll"];
    default: return ["observe-screen"];
  }
}
export function intakeCommand(transcript: string, opts: { final: boolean; source: CommandSource }): IntakeResult {
  const text = transcript.trim();
  const intent = classifyIntent(text);
  const held = HELD_KINDS.filter(([re]) => re.test(text)).map(([, kind]) => kind);
  const worst = held
    .map((kind) => ({ kind, tier: gate({ kind, detail: "" }).tier }))
    .sort((a, b) => b.tier - a.tier)[0]?.kind;
  return {
    phase: opts.final ? "final" : "partial",
    transcript: redactSecrets(text),
    intent,
    // Early start: partials prepare only. Finals may proceed to the gate.
    prepare: intent === "stop" ? [] : prepareSteps(intent),
    heldBack: opts.final ? [] : held,
    gate: worst ? gate({ kind: worst, detail: redactSecrets(text) }) : null,
    stop: intent === "stop",
  };
}

// ---------------------------------------------------------------------------
// 4. Session state machine: interrupt / steer / takeover.
// User input always wins: barge-in stop, mid-task steer (new instruction
// replaces the goal), mouse/touch takeover (agent pauses instantly and
// only resumes on explicit "continue").
// ---------------------------------------------------------------------------
export type SessionState = "idle" | "listening" | "planning" | "acting" | "paused-confirm" | "takeover" | "interrupted" | "done" | "failed";
export interface SessionEvent { atMs: number; type: string; detail: string }

export class SkydiveSession {
  state: SessionState = "idle";
  goal = "";
  readonly stream: ScreenStream;
  readonly overlay = new Overlay();
  private events: SessionEvent[] = [];
  private stepCount = 0;
  readonly maxSteps: number;
  private fingerprints: string[] = [];
  latencyMs: number[] = [];

  constructor(source: StreamSource = "desktop-capture", opts: { maxSteps?: number } = {}) {
    this.stream = new ScreenStream(source);
    this.maxSteps = opts.maxSteps ?? 25;
  }
  private log(type: string, detail: string, atMs: number): void {
    this.events.push({ atMs, type, detail: redactSecrets(detail) });
    if (this.events.length > 500) this.events.splice(0, this.events.length - 500);
  }
  start(goal: string, atMs: number): void {
    this.goal = goal; this.state = "planning"; this.stepCount = 0; this.fingerprints = [];
    this.log("start", goal, atMs);
  }
  beginActing(atMs: number): void { if (this.state === "planning" || this.state === "listening") { this.state = "acting"; this.log("acting", this.goal, atMs); } }
  /** Barge-in: voice/text stop kills the task immediately, any state. */
  interrupt(reason: string, atMs: number): boolean {
    if (this.state === "done" || this.state === "idle") return false;
    this.state = "interrupted"; this.overlay.clear();
    this.log("interrupt", reason, atMs);
    return true;
  }
  /** Steer: user redirects mid-task; old goal dropped, new goal planned. */
  steer(newGoal: string, atMs: number): void {
    this.log("steer", `${this.goal} -> ${newGoal}`, atMs);
    this.goal = newGoal; this.state = "planning"; this.stepCount = 0; this.fingerprints = [];
  }
  /** Takeover: user grabbed mouse/touch. Agent yields until explicit resume. */
  takeover(atMs: number): void {
    if (this.state === "acting" || this.state === "planning") {
      this.state = "takeover"; this.overlay.clear(); this.log("takeover", "user input priority", atMs);
    }
  }
  resume(atMs: number): boolean {
    if (this.state !== "takeover" && this.state !== "interrupted" && this.state !== "paused-confirm") return false;
    this.state = "planning"; this.log("resume", this.goal, atMs); return true;
  }
  pauseForConfirm(atMs: number): void { this.state = "paused-confirm"; this.log("pause-confirm", this.goal, atMs); }
  finish(ok: boolean, atMs: number, detail = ""): void {
    this.state = ok ? "done" : "failed"; this.overlay.clear(); this.log(ok ? "done" : "failed", detail, atMs);
  }
  /**
   * One perceive→act→verify step. Returns a verdict the executor obeys:
   * proceed / settled-wait / stuck-recover / budget-exhausted / not-acting.
   * Loop detection: same fingerprint 3x or A-B-A pattern = stuck.
   */
  stepVerdict(atMs: number): { verdict: string; stepsUsed: number } {
    if (this.state !== "acting") return { verdict: "not-acting", stepsUsed: this.stepCount };
    if (this.stepCount >= this.maxSteps) { this.finish(false, atMs, "step budget exhausted"); return { verdict: "budget-exhausted", stepsUsed: this.stepCount }; }
    this.stepCount += 1;
    const fp = this.stream.latest()?.fingerprint ?? "";
    this.fingerprints.push(fp);
    const n = this.fingerprints.length;
    const sameThrice = n >= 3 && this.fingerprints[n - 1] === this.fingerprints[n - 2] && this.fingerprints[n - 2] === this.fingerprints[n - 3];
    const aba = n >= 3 && this.fingerprints[n - 1] === this.fingerprints[n - 3] && this.fingerprints[n - 1] !== this.fingerprints[n - 2];
    if (sameThrice || aba) { this.log("stuck", aba ? "A-B-A loop" : "screen unchanged x3", atMs); return { verdict: "stuck-recover", stepsUsed: this.stepCount }; }
    if (!this.stream.isSettled(atMs)) return { verdict: "settled-wait", stepsUsed: this.stepCount };
    return { verdict: "proceed", stepsUsed: this.stepCount };
  }
  recordLatency(ms: number): void { if (ms >= 0) this.latencyMs.push(ms); }
  status(): { state: SessionState; goal: string; stepsUsed: number; maxSteps: number;
    stream: ReturnType<ScreenStream["stats"]>; medianLatencyMs: number | null; events: SessionEvent[] } {
    const sorted = [...this.latencyMs].sort((a, b) => a - b);
    return { state: this.state, goal: redactSecrets(this.goal), stepsUsed: this.stepCount, maxSteps: this.maxSteps,
      stream: this.stream.stats(), medianLatencyMs: sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null,
      events: this.events.slice(-30) };
  }
}

// ---------------------------------------------------------------------------
// 5. Pause before send/delete: exact-payload confirmation checkpoint.
// The agent shows precisely what will happen; approval is one-time, bound
// to the payload hash, and expires. Payment/OTP stay human-only outright.
// ---------------------------------------------------------------------------
export interface ConfirmCheckpoint {
  id: string; kind: string; summary: string; payloadHash: string;
  createdAtMs: number; expiresAtMs: number; gate: GateDecision;
  status: "pending" | "approved" | "rejected" | "expired" | "consumed";
}
export class ConfirmGate {
  private checkpoints = new Map<string, ConfirmCheckpoint>();
  private counter = 0;
  request(kind: string, summary: string, payload: string, nowMs: number, ttlMs = 120_000): ConfirmCheckpoint {
    const decision = gate({ kind, detail: redactSecrets(summary) });
    const cp: ConfirmCheckpoint = {
      id: `confirm-${++this.counter}`, kind, summary: redactSecrets(summary),
      payloadHash: createHash("sha256").update(payload).digest("hex").slice(0, 16),
      createdAtMs: nowMs, expiresAtMs: nowMs + ttlMs, gate: decision,
      status: decision.decision === "human-only" ? "rejected" : "pending",
    };
    this.checkpoints.set(cp.id, cp);
    return cp;
  }
  decide(id: string, approve: boolean, nowMs: number): ConfirmCheckpoint | null {
    const cp = this.checkpoints.get(id);
    if (!cp || cp.status !== "pending") return cp ?? null;
    if (nowMs > cp.expiresAtMs) { cp.status = "expired"; return cp; }
    cp.status = approve ? "approved" : "rejected";
    return cp;
  }
  /** Consume an approval exactly once, only for the identical payload. */
  consume(id: string, payload: string, nowMs: number): boolean {
    const cp = this.checkpoints.get(id);
    if (!cp || cp.status !== "approved" || nowMs > cp.expiresAtMs) return false;
    if (createHash("sha256").update(payload).digest("hex").slice(0, 16) !== cp.payloadHash) return false;
    cp.status = "consumed";
    return true;
  }
  pending(): ConfirmCheckpoint[] { return [...this.checkpoints.values()].filter((c) => c.status === "pending"); }
}

// ---------------------------------------------------------------------------
// 6. Pilot adapters: one action vocabulary across Windows UIA, browser DOM
// and Android accessibility. Grounding priority is tree/DOM first, vision
// second, raw coordinates last — coordinates rot when windows move.
// ---------------------------------------------------------------------------
export type PilotSurface = "windows-uia" | "browser-dom" | "android-accessibility" | "phone-mirror";
export type Grounding = "tree" | "dom" | "vision-som" | "coordinates";
export interface PilotAction {
  surface: PilotSurface;
  action: UiaAction | { type: "navigate"; url: string } | { type: "key"; keys: string };
  grounding: Grounding;
  /** Set-of-Mark index when grounding is vision-som. */
  mark?: number;
  verify: string; // external check after acting
}
const GROUNDING_RANK: Record<Grounding, number> = { tree: 0, dom: 0, "vision-som": 1, coordinates: 2 };
export function validatePilotAction(input: unknown): { ok: boolean; action?: PilotAction; error?: string; gate?: GateDecision } {
  if (!input || typeof input !== "object") return { ok: false, error: "action must be an object" };
  const r = input as Record<string, unknown>;
  const surfaces: PilotSurface[] = ["windows-uia", "browser-dom", "android-accessibility", "phone-mirror"];
  if (!surfaces.includes(r.surface as PilotSurface)) return { ok: false, error: `surface must be one of ${surfaces.join(", ")}` };
  const grounding = (r.grounding as Grounding) ?? "tree";
  if (!(grounding in GROUNDING_RANK)) return { ok: false, error: "unknown grounding" };
  const raw = r.action as Record<string, unknown> | undefined;
  if (!raw?.type) return { ok: false, error: "action.type required" };
  let action: PilotAction["action"];
  if (raw.type === "navigate") {
    if (typeof raw.url !== "string" || !raw.url.startsWith("https://")) return { ok: false, error: "navigate needs an https url" };
    action = { type: "navigate", url: raw.url };
  } else if (raw.type === "key") {
    if (typeof raw.keys !== "string" || !raw.keys) return { ok: false, error: "key needs keys" };
    action = { type: "key", keys: raw.keys };
  } else {
    const v = validateUiaAction(raw);
    if (!v.ok || !v.action) return { ok: false, error: v.error ?? "invalid action" };
    action = v.action;
  }
  // Dangerous targets pause regardless of surface or grounding.
  const targetText = JSON.stringify(action).toLowerCase();
  const danger = /\b(send|delete|pay|buy|order|place order|checkout)\b/.test(targetText);
  return { ok: true, gate: danger ? gate({ kind: "send-message", detail: redactSecrets(targetText) }) : undefined,
    action: { surface: r.surface as PilotSurface, action, grounding,
      mark: typeof r.mark === "number" ? r.mark : undefined,
      verify: typeof r.verify === "string" && r.verify ? r.verify : "screen fingerprint changes as expected" } };
}
/** Pick the best-grounded candidate; coordinates only when nothing better. */
export function bestGrounding(candidates: PilotAction[]): PilotAction | null {
  return [...candidates].sort((a, b) => GROUNDING_RANK[a.grounding] - GROUNDING_RANK[b.grounding])[0] ?? null;
}

// ---------------------------------------------------------------------------
// 7. Phone mirroring session (WhatsApp/Zepto on the mirrored phone, as in
// the demo video's iPhone Mirroring segment). Concept model: pairing is
// user-approved, the mirror is a stream source + Pilot surface, and every
// send/order inside it still passes the confirm gate. No silent control.
// ---------------------------------------------------------------------------
export interface MirrorSession {
  id: string; deviceLabel: string; platform: "android" | "ios";
  state: "pairing-pending" | "connected" | "disconnected";
  streamSource: "phone-mirror"; surface: "phone-mirror";
  note: string;
}
export function createMirrorSession(deviceLabel: string, platform: "android" | "ios"): MirrorSession {
  return { id: `mirror-${createHash("sha256").update(deviceLabel + platform).digest("hex").slice(0, 8)}`,
    deviceLabel, platform, state: "pairing-pending", streamSource: "phone-mirror", surface: "phone-mirror",
    note: "User approves pairing on the phone; agent never pairs silently. Send/order inside the mirror still pause for confirmation." };
}

// ---------------------------------------------------------------------------
// 8. Worked flows — the demo-video repertoire as gated step plans.
// Each step: surface, action description, verify check, gate kind if any.
// Execution belongs to adapters; this is the checked plan they follow.
// ---------------------------------------------------------------------------
export interface FlowStep { title: string; surface: PilotSurface | "code" | "human"; verify: string; gateKind?: string }
export interface Flow { id: string; title: string; steps: FlowStep[] }
export const FLOWS: Record<string, Flow> = {
  "edit-video-davinci": { id: "edit-video-davinci", title: "Edit video (DaVinci Resolve / OpenReel / FFmpeg)", steps: [
    { title: "Probe media, snapshot originals", surface: "code", verify: "duration/resolution/audio known" },
    { title: "Transcript + silence + scene analysis", surface: "code", verify: "word timestamps exist" },
    { title: "Learn unknown technique from tutorial transcript", surface: "code", verify: "draft skill passes 10s sample" },
    { title: "Build timeline (OpenReel model / Resolve scripting / FFmpeg)", surface: "code", verify: "timeline validates" },
    { title: "Open editor, highlight timeline, review first cut on stream", surface: "windows-uia", verify: "preview frame matches timeline" },
    { title: "Render draft + QA loudness/black-frames/captions", surface: "code", verify: "QA checks pass" },
    { title: "Human review, export final", surface: "human", verify: "user approved final", gateKind: "publish" },
  ]},
  "whatsapp-mirror": { id: "whatsapp-mirror", title: "WhatsApp via phone mirror", steps: [
    { title: "Pair mirror (user approves on phone)", surface: "human", verify: "mirror connected", gateKind: "grant-media-projection" },
    { title: "Open WhatsApp, search contact, highlight chat row", surface: "phone-mirror", verify: "exact contact chat open" },
    { title: "Type draft message", surface: "phone-mirror", verify: "draft text visible, unsent" },
    { title: "Pause: show exact recipient + message", surface: "human", verify: "user approved", gateKind: "send-message" },
    { title: "Tap Send, verify message in thread", surface: "phone-mirror", verify: "message bubble present" },
  ]},
  "zepto-mirror": { id: "zepto-mirror", title: "Zepto/grocery via phone mirror", steps: [
    { title: "Pair mirror (user approves on phone)", surface: "human", verify: "mirror connected", gateKind: "grant-media-projection" },
    { title: "Search items, add to cart, highlight cart total", surface: "phone-mirror", verify: "cart matches list" },
    { title: "Pause at checkout: user pays", surface: "human", verify: "user completed payment", gateKind: "payment" },
  ]},
  "play-music": { id: "play-music", title: "Play music by voice", steps: [
    { title: "Open music app, search track", surface: "windows-uia", verify: "exact track row visible" },
    { title: "Play, verify playback state", surface: "windows-uia", verify: "pause icon / progress moving" },
  ]},
  "build-snake-game": { id: "build-snake-game", title: "Build a snake game", steps: [
    { title: "Scaffold project files", surface: "code", verify: "files exist" },
    { title: "Write game code, run tests", surface: "code", verify: "tests pass" },
    { title: "Open in browser, steer with arrow keys, verify movement", surface: "browser-dom", verify: "score/canvas changes" },
  ]},
  "draw-paint": { id: "draw-paint", title: "Draw in Paint", steps: [
    { title: "Open Paint, highlight canvas", surface: "windows-uia", verify: "canvas visible" },
    { title: "Draw strokes with overlay guide", surface: "windows-uia", verify: "pixels changed on canvas" },
    { title: "Pause before save/delete", surface: "human", verify: "user approved", gateKind: "delete" },
  ]},
};
export function flowForIntent(intent: string): Flow | null {
  const map: Record<string, string> = { "edit-video": "edit-video-davinci", whatsapp: "whatsapp-mirror",
    "grocery-order": "zepto-mirror", "play-music": "play-music", "build-game": "build-snake-game", draw: "draw-paint" };
  return FLOWS[map[intent] ?? ""] ?? null;
}

// ---------------------------------------------------------------------------
// 9. Manager: one live session + confirm gate, exposed to routes.
// In-memory by design (a live desktop session is not a durable record);
// plans/skills/audit persistence lives in service.ts.
// ---------------------------------------------------------------------------
export class SkydiveManager {
  session: SkydiveSession | null = null;
  readonly confirms = new ConfirmGate();
  private stabilizer = new PartialStabilizer();
  readonly speculation = new SpeculativePrefetch();
  /** Last reversible intent speculatively prepared from a partial. */
  speculativeIntent: string | null = null;
  startSession(goal: string, source: StreamSource, nowMs: number): SkydiveSession {
    this.session = new SkydiveSession(source);
    this.session.start(goal, nowMs);
    return this.session;
  }
  /** Voice/text intake wired to the session: stop interrupts, steer redirects. */
  command(transcript: string, opts: { final: boolean; source: CommandSource; nowMs: number }): IntakeResult & { flow: Flow | null; speculative: string | null } {
    const t0 = performance.now();
    const result = intakeCommand(transcript, opts);
    profiler.record("skydive.intake", performance.now() - t0);
    if (!opts.final) {
      // Early start, safely: once the intent is stable across partials,
      // record the reversible prep so the final transcript skips straight
      // to acting. Dangerous transcripts never reach here (stabilizer).
      const stable = this.stabilizer.feed(transcript, result.intent);
      if (stable) {
        this.speculativeIntent = stable;
        this.speculation.speculate(stable, async () => prepareSteps(stable));
      }
    } else {
      this.stabilizer.reset();
      if (this.speculativeIntent !== result.intent) this.speculation.cancelAll();
      this.speculativeIntent = null;
    }
    if (result.stop && this.session) this.session.interrupt("voice stop", opts.nowMs);
    else if (opts.final && this.session && (this.session.state === "acting" || this.session.state === "planning")) {
      this.session.steer(transcript.trim(), opts.nowMs);
    }
    return { ...result, flow: flowForIntent(result.intent), speculative: this.speculativeIntent };
  }
}
