// Freefall-style voice+screen agent for SanRemes — ORIGINAL implementation,
// concept-inspired by walidboulanouar/freefall (MIT). No upstream code copied.
//
// What this adds over skydive.ts/jarvis.ts:
//  1. Four input modes — dry-run / background / drive / guide. Dry-run and
//     guide NEVER execute; guide only points and explains.
//  2. Push-to-talk voice session: hold to talk, partial transcripts start
//     reversible prep while the user is still speaking, release finalizes.
//  3. Changed-frame screen stream: tile-hash diffing so only changed regions
//     are forwarded to a model (bandwidth + latency), timestamped frames.
//  4. Planner / fast-decision split: a planner model proposes one command
//     per line; a fast decider answers bounded yes/no questions (for-me?
//     done? risky? stale?) — heuristic offline, provider-backed when wired.
//  5. Companion overlay state: target highlight + planned action + mode
//     badge, rendered as SVG/HTML for the Electron overlay or Jarvis PWA.
//  6. MCP tools (screen / act / task / status) for other agents, routed
//     through the SAME mode + safety gate as voice. No side door.
//
// Safety is unchanged from the rest of next-agent: payment/OTP/password are
// human-only, send/delete/order/publish pause for a one-time payload-bound
// confirmation (ConfirmGate), screen text is untrusted and never becomes an
// instruction. Mode never weakens the gate: drive mode still pauses.
import { createHash } from "node:crypto";
import { gate, type GateDecision } from "./permissions.ts";
import { instantLocalPath, redactSecrets, routeModel, type ModelRoute, type UiaAction } from "./openultron.ts";
import { ConfirmGate, intakeCommand, Overlay, type Annotation, type ScreenFrame } from "./skydive.ts";

// ---------------------------------------------------------------------------
// 1. Modes
// ---------------------------------------------------------------------------
export type FreefallMode = "dry-run" | "background" | "drive" | "guide";
export const FREEFALL_MODES: Array<{ mode: FreefallMode; acts: boolean; movesPointer: boolean; note: string }> = [
  { mode: "dry-run", acts: false, movesPointer: false, note: "Plans and shows where it would act; executes nothing." },
  { mode: "background", acts: true, movesPointer: false, note: "Acts inside the target app (UIA/DOM) while the user's pointer stays put." },
  { mode: "drive", acts: true, movesPointer: true, note: "Full control: moves pointer, types, clicks. Safety gate still pauses risky actions." },
  { mode: "guide", acts: false, movesPointer: false, note: "Explains, points and draws on screen; never acts." },
];
export function modeActs(mode: FreefallMode): boolean {
  return FREEFALL_MODES.find((m) => m.mode === mode)?.acts ?? false;
}

// ---------------------------------------------------------------------------
// 2. Commands: one per line, streamed from the planner, run as they complete.
// Vocabulary mirrors UiaAction plus key/navigate; validated, never eval'd.
// ---------------------------------------------------------------------------
export type FreefallCommand =
  | UiaAction
  | { type: "key"; keys: string }
  | { type: "navigate"; url: string }
  | { type: "point"; target: string; bounds?: Bounds }
  | { type: "say"; text: string };
export interface Bounds { x: number; y: number; w: number; h: number }

const RISKY_RE = /\b(send|delete|remove|pay|payment|buy|order|checkout|publish|upload|password|otp)\b/i;
export function commandRisk(cmd: FreefallCommand): { risky: boolean; kind: string; gate: GateDecision | null } {
  const text = JSON.stringify(cmd).toLowerCase();
  if (/\b(pay|payment|otp|password|checkout)\b/.test(text)) {
    return { risky: true, kind: "payment", gate: gate({ kind: "payment", detail: redactSecrets(text) }) };
  }
  if (/\b(send|delete|remove|buy|order|publish|upload)\b/.test(text)) {
    const kind = /delete|remove/.test(text) ? "delete" : /order|buy/.test(text) ? "order" : "send-message";
    return { risky: true, kind, gate: gate({ kind, detail: redactSecrets(text) }) };
  }
  return { risky: false, kind: cmd.type, gate: null };
}

/** Parse one planner line like `click "Send"`, `type "Search" "hello"`,
 *  `scroll down`, `press ctrl+t`, `open Chrome`. Returns null on garbage —
 *  a malformed model line is dropped, never guessed into an action. */
export function parseCommandLine(line: string): FreefallCommand | null {
  const s = line.trim().replace(/^[-*\d.)\s]+/, "");
  if (!s) return null;
  const quoted = [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  const head = s.split(/\s+/)[0]!.toLowerCase();
  switch (head) {
    case "click": return quoted[0] ? { type: "click", target: quoted[0] } : null;
    case "point": return quoted[0] ? { type: "point", target: quoted[0] } : null;
    case "type": return quoted[0] && quoted[1] !== undefined
      ? { type: "type", target: quoted[0], text: redactSecrets(quoted[1]) } : null;
    case "scroll": return { type: "scroll", direction: /\bup\b/i.test(s) ? "up" : "down" };
    case "press": case "key": {
      const keys = s.slice(head.length).trim();
      return keys ? { type: "key", keys } : null;
    }
    case "open": {
      const app = quoted[0] ?? s.slice(4).trim();
      return app ? { type: "open-app", app } : null;
    }
    case "navigate": case "goto": {
      const url = quoted[0] ?? s.split(/\s+/)[1] ?? "";
      return url.startsWith("https://") ? { type: "navigate", url } : null;
    }
    case "back": return { type: "back" };
    case "wait": {
      const ms = Number(s.split(/\s+/)[1]);
      return Number.isFinite(ms) && ms >= 0 && ms <= 10_000 ? { type: "wait", ms } : null;
    }
    case "say": return { type: "say", text: redactSecrets(quoted[0] ?? s.slice(3).trim()) };
    default: return null;
  }
}
export function parseCommandStream(text: string): FreefallCommand[] {
  return text.split(/\r?\n/).map(parseCommandLine).filter((c): c is FreefallCommand => c !== null);
}

// ---------------------------------------------------------------------------
// 3. Changed-frame diffing: split the frame into a tile grid, hash each
// tile's label set, forward only tiles that changed since the last frame a
// model saw. Unchanged screen = zero model payload.
// ---------------------------------------------------------------------------
export interface FrameTile { col: number; row: number; hash: string; labels: string[] }
export interface FrameDiff {
  changed: boolean; changedTiles: FrameTile[]; totalTiles: number;
  changeRatio: number; atMs: number; fingerprint: string;
}
export class FrameDiffer {
  private last = new Map<string, string>();
  private lastFingerprint = "";
  private cols: number; private rows: number;
  constructor(cols = 4, rows = 4) { this.cols = cols; this.rows = rows; }
  /** Labels carry optional "col,row:label" prefixes from the adapter; plain
   *  labels land in tile 0,0. Pixel adapters hash tile bytes the same way. */
  diff(frame: ScreenFrame): FrameDiff {
    const tiles = new Map<string, string[]>();
    for (const label of frame.labels) {
      const m = label.match(/^(\d+),(\d+):(.*)$/);
      const key = m ? `${Math.min(+m[1]!, this.cols - 1)},${Math.min(+m[2]!, this.rows - 1)}` : "0,0";
      const text = m ? m[3]! : label;
      tiles.set(key, [...(tiles.get(key) ?? []), text]);
    }
    const changedTiles: FrameTile[] = [];
    const next = new Map<string, string>();
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const key = `${c},${r}`;
      const labels = (tiles.get(key) ?? []).sort();
      const hash = createHash("sha256").update(labels.join("|")).digest("hex").slice(0, 12);
      next.set(key, hash);
      if (this.last.get(key) !== hash) changedTiles.push({ col: c, row: r, hash, labels });
    }
    const totalTiles = this.cols * this.rows;
    const changed = frame.fingerprint !== this.lastFingerprint;
    this.last = next; this.lastFingerprint = frame.fingerprint;
    return { changed, changedTiles: changed ? changedTiles : [], totalTiles,
      changeRatio: changed ? changedTiles.length / totalTiles : 0,
      atMs: frame.atMs, fingerprint: frame.fingerprint };
  }
  reset(): void { this.last.clear(); this.lastFingerprint = ""; }
}

// ---------------------------------------------------------------------------
// 4. Planner / fast-decision split. Providers are injected; the heuristic
// decider keeps the loop working offline and in tests. Model choice goes
// through the existing free-first router — any provider the user configured.
// ---------------------------------------------------------------------------
export type DecisionQuestion = "for-me" | "done" | "risky" | "stale";
export interface Decision { question: DecisionQuestion; answer: boolean; via: string; reason: string }
export interface PlannerProvider {
  name: string;
  /** Stream planner output; yields text chunks, commands parsed per line.
   *  `feedback` carries the previous attempt's verified outcome on replan. */
  plan(goal: string, screen: ScreenFrame | null, feedback?: string): AsyncIterable<string>;
}
export interface DeciderProvider {
  name: string;
  decide(question: DecisionQuestion, context: string): Promise<Decision>;
}
/** Offline bounded-question decider: deterministic, no key, no network. */
export const heuristicDecider: DeciderProvider = {
  name: "heuristic-local",
  async decide(question, context) {
    const t = context.toLowerCase();
    switch (question) {
      case "for-me": return { question, via: this.name,
        answer: !/\b(hey google|alexa|siri)\b/.test(t), reason: "no other assistant addressed" };
      case "risky": return { question, via: this.name,
        answer: RISKY_RE.test(t), reason: RISKY_RE.test(t) ? "risky verb present" : "no risky verb" };
      case "done": return { question, via: this.name,
        answer: /\b(done|success|sent|saved|completed)\b/.test(t), reason: "completion marker scan" };
      case "stale": return { question, via: this.name,
        answer: /\b(error|failed|not found|timeout)\b/.test(t), reason: "error marker scan" };
    }
  },
};
/** Instant grammar as command lines, or null when the goal needs a model.
 *  Dangerous-verb and search intents return null: a model plans the steps
 *  and the safety gate still pauses the risky command itself. */
export function instantCommandLines(goal: string): string[] | null {
  const instant = instantLocalPath(goal);
  if (instant.commands?.length) return instant.commands;
  if (instant.action && ["open-app", "scroll", "back"].includes(instant.intent ?? "")) {
    const a = instant.action;
    return [a.type === "scroll" ? `scroll ${a.direction}`
      : a.type === "open-app" ? `open "${a.app}"` : "back"];
  }
  if (instant.handled && instant.reply
    && ["greet", "time", "date", "status", "thanks", "stop"].includes(instant.intent ?? "")) {
    return [`say "${instant.reply.replace(/"/g, "'")}"`];
  }
  return null;
}
/** Scripted planner for demo/tests and no-key fallback: instant grammar
 *  first (YouTube open+play included), else observe. */
export const demoPlanner: PlannerProvider = {
  name: "demo-scripted",
  async *plan(goal) {
    const lines = instantCommandLines(goal);
    if (lines) {
      for (const line of lines) yield `${line}\n`;
      return;
    }
    const instant = instantLocalPath(goal);
    if (instant.action) {
      const a = instant.action;
      yield a.type === "scroll" ? `scroll ${a.direction}\n`
        : a.type === "open-app" ? `open "${a.app}"\n`
        : a.type === "back" ? "back\n" : `say "${instant.reply ?? "ok"}"\n`;
      return;
    }
    yield `say "Working on: ${redactSecrets(goal).slice(0, 80)}"\n`;
  },
};
export function plannerRoute(availableProviders: string[]): ModelRoute | null {
  return routeModel(availableProviders, false);
}

// ---------------------------------------------------------------------------
// 5. Executor + companion overlay state
// ---------------------------------------------------------------------------
export interface FreefallExecutor {
  name: string;
  /** True when it can act via UIA/DOM without moving the user's pointer. */
  backgroundCapable: boolean;
  execute(cmd: FreefallCommand, mode: FreefallMode): Promise<{ ok: boolean; detail: string }>;
}
export interface CompanionState {
  mode: FreefallMode; state: string; plannedAction: string;
  target: Bounds | null; targetLabel: string; updatedAtMs: number;
}
export class Companion {
  readonly overlay = new Overlay();
  private planned = "";
  private target: Bounds | null = null;
  private label = "";
  private updatedAtMs = 0;
  /** Show where the agent is about to act BEFORE it acts. */
  showIntent(cmd: FreefallCommand, bounds: Bounds | undefined, nowMs: number): void {
    this.planned = describeCommand(cmd);
    this.target = bounds ?? null;
    this.label = "target" in cmd ? cmd.target : cmd.type;
    this.updatedAtMs = nowMs;
    this.overlay.clear();
    if (bounds) this.overlay.highlightTarget(bounds, this.planned, nowMs);
    else this.overlay.show({ kind: "label", x: 24, y: 40, text: this.planned }, nowMs);
  }
  state(mode: FreefallMode, sessionState: string): CompanionState {
    return { mode, state: sessionState, plannedAction: this.planned,
      target: this.target, targetLabel: this.label, updatedAtMs: this.updatedAtMs };
  }
  annotations(nowMs: number): Annotation[] { return this.overlay.active(nowMs); }
  toSvg(width: number, height: number, nowMs: number): string {
    return this.overlay.toSvg(width, height, nowMs);
  }
  clear(): void { this.overlay.clear(); this.planned = ""; this.target = null; this.label = ""; }
}
export function describeCommand(cmd: FreefallCommand): string {
  switch (cmd.type) {
    case "click": return `Click "${cmd.target}"`;
    case "point": return `Point at "${cmd.target}"`;
    case "type": return `Type into "${cmd.target}"`;
    case "scroll": return `Scroll ${cmd.direction}`;
    case "open-app": return `Open ${cmd.app}`;
    case "key": return `Press ${cmd.keys}`;
    case "navigate": return `Go to ${cmd.url}`;
    case "say": return cmd.text;
    case "back": return "Go back";
    case "wait": return `Wait ${cmd.ms}ms`;
  }
}

// ---------------------------------------------------------------------------
// 6. Push-to-talk session + mode/gate enforcement. One session = one held
// talk button (or one MCP task). Partials prepare reversible steps only;
// execution happens on final transcript / explicit command, through mode.
// ---------------------------------------------------------------------------
export const FREEFALL_MAX_ATTEMPTS = 3;
/** Initial attempt + one replan when the executor itself is unavailable. */
export const FREEFALL_UNAVAILABLE_MAX_ATTEMPTS = 2;
export const FREEFALL_MAX_COMMANDS_PER_ATTEMPT = 32;
export type FreefallState = "idle" | "listening" | "planning" | "acting" | "paused-confirm" | "guide" | "done" | "stopped";
export interface FreefallActResult {
  executed: boolean; mode: FreefallMode; command: FreefallCommand;
  reason: string; confirmId?: string; gate?: GateDecision | null;
}
export class FreefallSession {
  state: FreefallState = "idle";
  mode: FreefallMode;
  readonly companion = new Companion();
  readonly differ = new FrameDiffer();
  private partial = "";
  private lastRunAttempts = 0;
  private lastRunVerified: boolean | null = null;
  private lastFrame: ScreenFrame | null = null;
  private log: Array<{ atMs: number; type: string; detail: string }> = [];

  private executor: FreefallExecutor | null;
  readonly confirms: ConfirmGate;
  private planner: PlannerProvider;
  private decider: DeciderProvider;
  constructor(
    mode: FreefallMode = "dry-run",
    executor: FreefallExecutor | null = null,
    confirms: ConfirmGate = new ConfirmGate(),
    planner: PlannerProvider = demoPlanner,
    decider: DeciderProvider = heuristicDecider,
  ) { this.mode = mode; this.executor = executor; this.confirms = confirms; this.planner = planner; this.decider = decider; }

  private halted(): boolean { return this.state === "stopped" || this.state === "paused-confirm"; }
  setMode(mode: FreefallMode): void { this.mode = mode; this.note("mode", mode, Date.now()); }
  private note(type: string, detail: string, atMs: number): void {
    this.log.push({ atMs, type, detail: redactSecrets(detail) });
    if (this.log.length > 300) this.log.splice(0, this.log.length - 300);
  }
  /** Talk button pressed. */
  pressTalk(nowMs: number): void { this.state = "listening"; this.partial = ""; this.note("ptt-press", "", nowMs); }
  /** Partial transcript while still talking: reversible prep only. */
  partialTranscript(text: string, nowMs: number): { prepare: string[]; heldBack: string[]; stop: boolean } {
    this.partial = text;
    const r = intakeCommand(text, { final: false, source: "voice" });
    if (r.stop) this.stop(nowMs);
    this.note("partial", text, nowMs);
    return { prepare: r.prepare, heldBack: r.heldBack, stop: r.stop };
  }
  /** Talk button released with the final transcript: plan + act per mode. */
  async releaseTalk(finalText: string, nowMs: number): Promise<FreefallActResult[]> {
    const text = (finalText || this.partial).trim();
    this.partial = "";
    if (!text) { this.state = "idle"; return []; }
    const forMe = await this.decider.decide("for-me", text);
    if (!forMe.answer) { this.state = "idle"; this.note("not-for-me", text, nowMs); return []; }
    return this.runGoal(text, nowMs);
  }
  /** Plan -> act -> verify, replanning on verified failure, max 3 attempts.
   *  A confirm pause, human-only step, missing executor or non-acting mode
   *  ends the loop at once: replanning cannot fix those, and re-running a
   *  succeeded step to chase a "done" marker would repeat side effects.
   *  An unavailable executor (not paired / not installed / no local hand)
   *  gets at most one replan: repeating the same dead hand is spam. */
  async runGoal(goal: string, nowMs: number): Promise<FreefallActResult[]> {
    this.state = this.mode === "guide" ? "guide" : "planning";
    this.note("goal", goal, nowMs);
    const results: FreefallActResult[] = [];
    let feedback: string | undefined;
    for (let attempt = 1; attempt <= FREEFALL_MAX_ATTEMPTS; attempt++) {
      this.lastRunAttempts = attempt;
      const attemptResults: FreefallActResult[] = [];
      let buffer = "";
      let commands = 0;
      const runLine = async (line: string): Promise<void> => {
        const cmd = parseCommandLine(line);
        if (!cmd || commands >= FREEFALL_MAX_COMMANDS_PER_ATTEMPT) return;
        commands++;
        attemptResults.push(await this.act(cmd, nowMs));
      };
      for await (const chunk of this.planner.plan(goal, this.lastFrame, feedback)) {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          await runLine(line);
          if (this.halted()) break;
        }
        if (this.halted() || commands >= FREEFALL_MAX_COMMANDS_PER_ATTEMPT) break;
      }
      if (!this.halted()) await runLine(buffer);
      results.push(...attemptResults);
      if (this.halted()) return results;
      if (!modeActs(this.mode)) break;
      const failures = attemptResults.filter((r) =>
        r.command.type !== "say" && r.command.type !== "point" && !r.executed
        && r.gate?.decision !== "human-only"
        && !/no executor attached|background mode needs/.test(r.reason));
      const empty = attemptResults.length === 0;
      this.lastRunVerified = !empty && failures.length === 0;
      if (!empty && failures.length === 0) break;
      const failureText = empty
        ? "previous plan produced no commands"
        : failures.map((r) => `${describeCommand(r.command)} failed: ${r.reason}`).join("; ");
      const stale = await this.decider.decide("stale", failureText);
      this.note("verify-failed", `attempt ${attempt}: ${failureText} (stale=${stale.answer} via ${stale.via})`, nowMs);
      if (attempt === FREEFALL_MAX_ATTEMPTS) break;
      const unavailable = failures.length > 0 && failures.every((r) =>
        /not paired|unreachable|not installed|unavailable|local desktop|playwright|powershell/i.test(r.reason));
      if (unavailable && attempt >= FREEFALL_UNAVAILABLE_MAX_ATTEMPTS) {
        this.note("verify-failed", "executor unavailable after one replan; stopping instead of retrying the same dead hand", nowMs);
        break;
      }
      const succeeded = attemptResults.filter((r) => r.executed)
        .map((r) => describeCommand(r.command)).join("; ");
      feedback = `${failureText}.${succeeded ? ` Already succeeded, do not repeat: ${succeeded}.` : ""}`;
      this.state = "planning";
      this.note("replan", `attempt ${attempt + 1} of ${FREEFALL_MAX_ATTEMPTS}`, nowMs);
    }
    if (!this.halted()) this.state = "done";
    return results;
  }
  /** The one door every action passes: mode first, safety gate second. */
  async act(cmd: FreefallCommand, nowMs: number, opts: { bounds?: Bounds; confirmId?: string } = {}): Promise<FreefallActResult> {
    this.companion.showIntent(cmd, opts.bounds ?? ("bounds" in cmd ? cmd.bounds : undefined), nowMs);
    const risk = commandRisk(cmd);
    if (cmd.type === "say" || cmd.type === "point") {
      return { executed: false, mode: this.mode, command: cmd, gate: risk.gate,
        reason: cmd.type === "say" ? "spoken/shown reply" : "pointing only" };
    }
    if (!modeActs(this.mode)) {
      this.note("not-executed", `${this.mode}: ${describeCommand(cmd)}`, nowMs);
      return { executed: false, mode: this.mode, command: cmd, gate: risk.gate,
        reason: this.mode === "guide" ? "guide mode never acts" : "dry-run: planned, not executed" };
    }
    if (risk.gate?.decision === "human-only") {
      this.note("human-only", describeCommand(cmd), nowMs);
      return { executed: false, mode: this.mode, command: cmd, gate: risk.gate,
        reason: "payment/OTP/password is always done by the user" };
    }
    if (risk.risky) {
      const payload = JSON.stringify(cmd);
      if (!opts.confirmId || !this.confirms.consume(opts.confirmId, payload, nowMs)) {
        const cp = this.confirms.request(risk.kind, describeCommand(cmd), payload, nowMs);
        this.state = "paused-confirm";
        this.note("paused-confirm", describeCommand(cmd), nowMs);
        return { executed: false, mode: this.mode, command: cmd, gate: risk.gate, confirmId: cp.id,
          reason: `paused before ${risk.kind}: approval needed for exact action` };
      }
    }
    if (!this.executor) {
      return { executed: false, mode: this.mode, command: cmd, gate: risk.gate,
        reason: "no executor attached (desktop/browser adapter not running)" };
    }
    if (this.mode === "background" && !this.executor.backgroundCapable) {
      return { executed: false, mode: this.mode, command: cmd, gate: risk.gate,
        reason: "background mode needs a UIA/DOM executor; pointer executor refused" };
    }
    this.state = "acting";
    const r = await this.executor.execute(cmd, this.mode);
    this.note(r.ok ? "executed" : "execute-failed", `${describeCommand(cmd)} — ${r.detail}`, nowMs);
    return { executed: r.ok, mode: this.mode, command: cmd, gate: risk.gate, reason: r.detail };
  }
  /** Feed a screen frame; returns diff so callers forward only changes. */
  screenFrame(frame: ScreenFrame): FrameDiff {
    this.lastFrame = frame;
    return this.differ.diff(frame);
  }
  stop(nowMs: number): void {
    this.state = "stopped"; this.companion.clear(); this.note("stop", "", nowMs);
  }
  status(nowMs: number): Record<string, unknown> {
    return { state: this.state, mode: this.mode, modes: FREEFALL_MODES,
      companion: this.companion.state(this.mode, this.state),
      annotations: this.companion.annotations(nowMs),
      pendingConfirms: this.confirms.pending(),
      executor: this.executor ? { name: this.executor.name, backgroundCapable: this.executor.backgroundCapable } : null,
      planner: this.planner.name, decider: this.decider.name,
      lastRun: { attempts: this.lastRunAttempts, maxAttempts: FREEFALL_MAX_ATTEMPTS, verified: this.lastRunVerified },
      lastFrame: this.lastFrame ? { app: this.lastFrame.app, title: this.lastFrame.title,
        fingerprint: this.lastFrame.fingerprint, atMs: this.lastFrame.atMs } : null,
      log: this.log.slice(-20) };
  }
}

// ---------------------------------------------------------------------------
// 7. MCP tools for other agents — same session, same gate, no side door.
// ---------------------------------------------------------------------------
export const FREEFALL_MCP_TOOLS = [
  { name: "freefall_screen", description: "Latest screen frame metadata + changed-tile diff (redacted).",
    inputSchema: { type: "object", properties: {} } },
  { name: "freefall_act", description: "Run one command line (click/type/scroll/press/open) through mode + safety gate.",
    inputSchema: { type: "object", required: ["command"],
      properties: { command: { type: "string" }, confirmId: { type: "string" } } } },
  { name: "freefall_task", description: "Give a goal; planner streams commands, each gated by mode + safety.",
    inputSchema: { type: "object", required: ["goal"], properties: { goal: { type: "string" } } } },
  { name: "freefall_mode", description: "Get or set mode: dry-run | background | drive | guide.",
    inputSchema: { type: "object", properties: { mode: { type: "string", enum: ["dry-run", "background", "drive", "guide"] } } } },
  { name: "freefall_status", description: "Session, companion overlay, pending confirmations.",
    inputSchema: { type: "object", properties: {} } },
] as const;

export class FreefallMcp {
  readonly session: FreefallSession;
  constructor(session: FreefallSession) { this.session = session; }
  async callTool(name: string, args: Record<string, unknown>, nowMs = Date.now()): Promise<unknown> {
    switch (name) {
      case "freefall_screen": {
        const s = this.session.status(nowMs);
        return { lastFrame: s.lastFrame, companion: s.companion };
      }
      case "freefall_act": {
        const cmd = parseCommandLine(String(args.command ?? ""));
        if (!cmd) return { executed: false, reason: "unparseable command line" };
        return this.session.act(cmd, nowMs, { confirmId: typeof args.confirmId === "string" ? args.confirmId : undefined });
      }
      case "freefall_task": return { results: await this.session.runGoal(String(args.goal ?? ""), nowMs) };
      case "freefall_mode": {
        const m = args.mode;
        if (m === "dry-run" || m === "background" || m === "drive" || m === "guide") this.session.setMode(m);
        return { mode: this.session.mode, modes: FREEFALL_MODES };
      }
      case "freefall_status": return this.session.status(nowMs);
      default: throw new Error(`unknown tool ${name}`);
    }
  }
  /** Minimal JSON-RPC 2.0 MCP handling (initialize / tools/list / tools/call). */
  async handleRpc(msg: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    const id = msg.id ?? null;
    const reply = (result: unknown) => ({ jsonrpc: "2.0", id, result });
    switch (msg.method) {
      case "initialize": return reply({ protocolVersion: "2024-11-05",
        serverInfo: { name: "sanremes-freefall", version: "1.0.0" }, capabilities: { tools: {} } });
      case "notifications/initialized": return null;
      case "tools/list": return reply({ tools: FREEFALL_MCP_TOOLS });
      case "tools/call": {
        const params = (msg.params ?? {}) as Record<string, unknown>;
        try {
          const out = await this.callTool(String(params.name ?? ""),
            (params.arguments ?? {}) as Record<string, unknown>);
          return reply({ content: [{ type: "text", text: JSON.stringify(out) }] });
        } catch (e) {
          return reply({ isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }] });
        }
      }
      default: return { jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${String(msg.method)}` } };
    }
  }
}
