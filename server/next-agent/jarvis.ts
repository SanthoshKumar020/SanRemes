// Jarvis layer for SanRemes — Skydive-shaped live voice agent, original code.
//
// Architecture (research 2026-12-19, jarvis-skydive report): laptop = brain +
// hands, phone = ears/mouth/eyes/remote (PWA in public/jarvis/), private
// LAN/mesh between them, deterministic tools first, vision clicking last.
// This module is the shared session both devices talk to: one transcript,
// whichever device spoke last gets the spoken reply, barge-in cancels speech
// AND pauses work, speculative prep on partial transcripts (reversible only).
//
// What is real here: device registry, voice/text intake with wake-phrase
// strip, deterministic instant path before any model, tool-layer hierarchy
// selection, speech chunking queue, live-screen frame intake + overlay via
// the Skydive supervisor, interrupt/steer/takeover, and the EXISTING
// confirm gate (unchanged — approvals stay exactly as they were).
// What is a hook: VAD/STT/TTS/wake engines. The phone PWA uses the browser's
// Web Speech APIs today; Moonshine/faster-whisper, Silero VAD, Kokoro,
// openWakeWord/sherpa-onnx and Pipecat SmallWebRTC plug in behind
// registerVoiceHook() when installed on the laptop. No engine is faked.
import { gate, type GateDecision } from "./permissions.ts";
import { instantLocalPath, redactSecrets, routeModel, wakeConfig, wakeDetected, type ModelRoute, type UiaAction } from "./openultron.ts";
import { classifyIntent, flowForIntent, SkydiveManager, type Annotation, type Flow, type StreamSource } from "./skydive.ts";

// ---------------------------------------------------------------------------
// Devices: laptop (brain+hands) and phone (ears/mouth/remote), one session.
// ---------------------------------------------------------------------------
export type DeviceKind = "laptop" | "phone";
export interface JarvisDevice {
  id: string; kind: DeviceKind; label: string;
  role: "brain+hands" | "ears+mouth+remote";
  capabilities: string[]; lastSeenMs: number;
}

// ---------------------------------------------------------------------------
// Voice pipeline hooks: cascade STT -> router -> TTS (auditable transcripts,
// structured tool calls, confirmations) rather than speech-to-speech.
// ---------------------------------------------------------------------------
export type VoiceStage = "wake" | "vad" | "stt" | "router" | "tts" | "transport";
export interface VoiceHook {
  stage: VoiceStage; engine: string; status: "browser-builtin" | "hook" | "registered";
  note: string;
}
const DEFAULT_HOOKS: VoiceHook[] = [
  { stage: "wake", engine: "hey machi (openWakeWord/sherpa-onnx KWS)", status: "hook",
    note: "Push-to-talk in the PWA today; offline KWS plugs in on laptop/phone. Pretrained openWakeWord model is CC BY-NC-SA — train own head for commercial." },
  { stage: "vad", engine: "Silero VAD + smart turn", status: "hook",
    note: "Browser recognition end-of-speech today; Silero enables true barge-in timing." },
  { stage: "stt", engine: "Web Speech (PWA) / Moonshine or faster-whisper (laptop)", status: "browser-builtin",
    note: "Partials stream in; reversible prep starts before the sentence ends." },
  { stage: "router", engine: "deterministic instant path, then fastest measured free model", status: "registered",
    note: "Local parser first — most commands never reach a model." },
  { stage: "tts", engine: "speechSynthesis (PWA) / Kokoro-82M (laptop)", status: "browser-builtin",
    note: "First clause synthesized separately to cut time-to-first-sound." },
  { stage: "transport", engine: "HTTPS same-origin (LAN/mesh) / Pipecat SmallWebRTC", status: "browser-builtin",
    note: "Never port-forward the agent; Tailscale/WireGuard mesh or same Wi-Fi only." },
];

// ---------------------------------------------------------------------------
// Deterministic tools first: every layer down is slower and more brittle.
// ---------------------------------------------------------------------------
export type ToolLayer = "api-mcp-cli" | "accessibility-tree" | "dom" | "vision-som" | "coordinates";
export const TOOL_LAYERS: Array<{ layer: ToolLayer; rank: number; note: string }> = [
  { layer: "api-mcp-cli", rank: 0, note: "API / MCP tool / CLI / script — exact, verifiable" },
  { layer: "accessibility-tree", rank: 1, note: "Windows UIA / Android accessibility element" },
  { layer: "dom", rank: 1, note: "Browser DOM element via Playwright/CDP" },
  { layer: "vision-som", rank: 2, note: "Vision grounding, Set-of-Mark index" },
  { layer: "coordinates", rank: 3, note: "Raw x/y — last resort, rots when windows move" },
];
export function chooseToolLayer(available: ToolLayer[]): ToolLayer {
  const ranked = TOOL_LAYERS.filter((t) => available.includes(t.layer)).sort((a, b) => a.rank - b.rank);
  return ranked[0]?.layer ?? "coordinates";
}
export interface ToolPlan { intent: string; layer: ToolLayer; surface: string; steps: string[]; flow: Flow | null }
export function toolPlanFor(intent: string, available: ToolLayer[] = ["api-mcp-cli", "accessibility-tree", "dom"]): ToolPlan {
  const layer = chooseToolLayer(available);
  const surface = intent === "whatsapp" || intent === "grocery-order" ? "phone-mirror"
    : layer === "dom" ? "browser-dom" : "windows-uia";
  return { intent, layer, surface, flow: flowForIntent(intent),
    steps: [`observe (${layer})`, "act on exact element", "verify screen changed as expected"] };
}

/** Split a reply so speech starts fast: first clause alone, rest follows. */
export function chunkSpeech(text: string): string[] {
  const clean = redactSecrets(text).trim();
  if (!clean) return [];
  const first = clean.match(/^.{1,48}?[.!?,;:]|^.{1,48}(?=\s)/)?.[0]?.trim();
  if (!first || first.length >= clean.length) return [clean];
  return [first, clean.slice(first.length).trim()].filter(Boolean);
}

export interface TranscriptEntry { atMs: number; deviceId: string; role: "user" | "jarvis"; text: string; final: boolean }
export interface VoiceResult {
  phase: "partial" | "final"; deviceId: string; replyTarget: string;
  transcript: string; intent: string; handledLocally: boolean;
  reply: string | null; speak: string[]; cancelledSpeech: boolean;
  prepare: string[]; speculative: string | null;
  action?: UiaAction; query?: string; gate?: GateDecision;
  toolPlan: ToolPlan | null; route: ModelRoute | null; stop: boolean;
}

export class JarvisManager {
  readonly sky: SkydiveManager;
  private devices = new Map<string, JarvisDevice>();
  private hooks = new Map<VoiceStage, VoiceHook>(DEFAULT_HOOKS.map((h) => [h.stage, h]));
  private transcript: TranscriptEntry[] = [];
  private speechQueue: string[] = [];
  lastSpeaker = "";
  constructor(sky = new SkydiveManager()) { this.sky = sky; }

  registerDevice(input: { id?: string; kind: DeviceKind; label?: string; capabilities?: string[] }, nowMs: number): JarvisDevice {
    const id = input.id?.trim() || `${input.kind}-${this.devices.size + 1}`;
    const device: JarvisDevice = {
      id, kind: input.kind, label: redactSecrets(input.label || id),
      role: input.kind === "laptop" ? "brain+hands" : "ears+mouth+remote",
      capabilities: input.capabilities ?? (input.kind === "laptop"
        ? ["brain", "hands:windows-uia", "hands:browser-dom", "screen-stream", "overlay"]
        : ["mic", "speaker", "push-to-talk", "confirm-buttons", "stop-button", "screen-thumbnail"]),
      lastSeenMs: nowMs,
    };
    this.devices.set(id, device);
    return device;
  }
  registerVoiceHook(stage: VoiceStage, engine: string): VoiceHook {
    const hook: VoiceHook = { stage, engine, status: "registered", note: "Registered by host adapter." };
    this.hooks.set(stage, hook);
    return hook;
  }

  private say(deviceId: string, text: string, nowMs: number): string[] {
    const chunks = chunkSpeech(text);
    this.speechQueue.push(...chunks);
    this.transcript.push({ atMs: nowMs, deviceId, role: "jarvis", text: redactSecrets(text), final: true });
    return chunks;
  }
  /** Speech finished on the device (or was cut): drain the queue. */
  speechDone(): string[] { const done = this.speechQueue; this.speechQueue = []; return done; }

  /**
   * One voice/text turn from either device. Barge-in: any new speech while
   * Jarvis is talking cancels the speech queue; "stop/vendam" also interrupts
   * the running task. Partials only prepare reversible steps. Finals hit the
   * deterministic instant path before any model route is even considered.
   * Existing approvals are untouched: gated kinds return their gate decision
   * exactly as permissions.ts decides today.
   */
  voice(input: { deviceId: string; transcript: string; final: boolean; source?: "voice" | "text"; providers?: string[] }, nowMs: number): VoiceResult {
    const device = this.devices.get(input.deviceId) ?? this.registerDevice(
      { id: input.deviceId, kind: input.deviceId.startsWith("laptop") ? "laptop" : "phone" }, nowMs);
    device.lastSeenMs = nowMs;
    const wake = wakeDetected(input.transcript, wakeConfig());
    const text = (wake.detected ? wake.command : input.transcript).trim().replace(/^[,.\s]+/, "");
    const cancelledSpeech = this.speechQueue.length > 0;
    if (cancelledSpeech) this.speechQueue = []; // barge-in: user voice wins
    this.lastSpeaker = device.id;
    const intake = this.sky.command(text, { final: input.final, source: input.source ?? "voice", nowMs });
    const base: VoiceResult = {
      phase: input.final ? "final" : "partial", deviceId: device.id, replyTarget: device.id,
      transcript: redactSecrets(text), intent: intake.intent, handledLocally: false,
      reply: null, speak: [], cancelledSpeech, prepare: intake.prepare,
      speculative: intake.speculative, toolPlan: null, route: null, stop: intake.stop,
    };
    if (!input.final) return base; // listening: prep only, never speak over the user
    this.transcript.push({ atMs: nowMs, deviceId: device.id, role: "user", text: redactSecrets(text), final: true });
    if (intake.stop) {
      const reply = "Stop panniten machi.";
      return { ...base, handledLocally: true, reply, speak: this.say(device.id, reply, nowMs) };
    }
    const instant = instantLocalPath(text);
    if (instant.handled) {
      const reply = instant.reply ?? "Seiren machi.";
      return { ...base, intent: instant.intent ?? intake.intent, handledLocally: true, reply,
        speak: this.say(device.id, reply, nowMs), action: instant.action, query: instant.query,
        gate: instant.gate, toolPlan: toolPlanFor(instant.intent ?? intake.intent),
        route: routeModel([], true) };
    }
    // Not deterministic: plan with tools-first hierarchy, route to the fastest
    // measured free model, narrate sparsely (voice = ack/questions/results).
    const plan = toolPlanFor(intake.intent);
    const reply = plan.flow ? `${plan.flow.title} start pandren machi.` : "Seiren machi, screen paathutu proceed pandren.";
    if (!this.sky.session) this.sky.startSession(text, "desktop-capture", nowMs);
    return { ...base, reply, speak: this.say(device.id, reply, nowMs), toolPlan: plan,
      gate: intake.gate ?? undefined, route: routeModel(input.providers ?? [], false) };
  }

  /** Live screen: event-driven frames from the laptop adapter (metadata +
   *  labels; pixels stay in the adapter), overlay annotations on top. */
  screenFrame(input: { width?: number; height?: number; app?: string; title?: string; labels?: string[]; source?: StreamSource }, nowMs: number) {
    if (!this.sky.session) this.sky.startSession("jarvis live screen", input.source ?? "desktop-capture", nowMs);
    const frame = this.sky.session!.stream.push({ atMs: nowMs, width: input.width || 1920,
      height: input.height || 1080, app: input.app, title: input.title, labels: input.labels });
    return { frame, settled: this.sky.session!.stream.isSettled(nowMs) };
  }
  screen(nowMs: number) {
    const session = this.sky.session;
    return {
      latest: session?.stream.latest() ?? null,
      settled: session?.stream.isSettled(nowMs) ?? false,
      annotations: session?.overlay.active(nowMs) ?? [],
      overlaySvg: session?.overlay.toSvg(1920, 1080, nowMs) ?? "",
    };
  }
  annotate(annotation: Annotation, nowMs: number, ttlMs = 4000): void {
    if (!this.sky.session) this.sky.startSession("jarvis overlay", "desktop-capture", nowMs);
    this.sky.session!.overlay.show(annotation, nowMs, ttlMs);
  }

  /** Stop/interrupt/steer/takeover/resume + confirm decisions (existing gate). */
  control(input: { action: string; reason?: string; goal?: string; confirmId?: string; approve?: boolean }, nowMs: number) {
    const session = this.sky.session;
    switch (input.action) {
      case "stop": case "interrupt":
        this.speechQueue = [];
        session?.interrupt(input.reason || "user stop", nowMs);
        break;
      case "takeover": session?.takeover(nowMs); break;
      case "resume": session?.resume(nowMs); break;
      case "steer": if (input.goal) session?.steer(input.goal, nowMs); break;
      case "begin": session?.beginActing(nowMs); break;
      case "confirm": {
        const cp = this.sky.confirms.decide(input.confirmId ?? "", input.approve === true, nowMs);
        if (cp?.status === "approved") session?.resume(nowMs);
        return { checkpoint: cp, session: session?.status() ?? null };
      }
      default: throw new Error("action must be stop|interrupt|takeover|resume|steer|begin|confirm");
    }
    return { session: session?.status() ?? null, pendingConfirms: this.sky.confirms.pending() };
  }
  /** Ask the existing confirm gate (payload-bound, expiring) — unchanged rules. */
  requestConfirm(kind: string, summary: string, payload: string, nowMs: number) {
    const cp = this.sky.confirms.request(kind, summary, payload, nowMs);
    if (cp.status === "pending") this.sky.session?.pauseForConfirm(nowMs);
    return cp;
  }

  status(nowMs: number) {
    return {
      devices: [...this.devices.values()],
      lastSpeaker: this.lastSpeaker,
      session: this.sky.session?.status() ?? null,
      pendingConfirms: this.sky.confirms.pending(),
      transcript: this.transcript.slice(-30),
      speechQueue: this.speechQueue,
      voicePipeline: [...this.hooks.values()],
      toolLayers: TOOL_LAYERS,
      screen: this.screen(nowMs),
      wake: wakeConfig(),
      note: "Laptop=brain+hands, phone=ears/mouth/remote. LAN/mesh only, never port-forward. Approvals unchanged.",
    };
  }
}
export { classifyIntent, gate };
