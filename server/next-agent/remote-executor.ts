// Desktop/Android executor adapters: SanRemes-side clients for the MACHI
// agents that own the real UIA / accessibility execution.
//   Windows: ~/workspace/phone-agent/windows-agent (HTTP :8765, pairing code
//     -> bearer token, scopes; /health /status /screen /ui/click|type|scroll
//     /command). UIA patterns run there, on the user's PC.
//   Android: ~/workspace/phone-agent/backend task queue (:8766, admin token
//     queues a task for a paired device; the phone agent polls + executes
//     via accessibility). SanRemes queues and can poll the result.
// Honest states only: not-paired / unreachable are reported as such, a
// queued task is never reported as done, tokens are never returned/logged.
import { randomUUID } from "node:crypto";
import { redactSecrets, type UiaAction } from "./openultron.ts";
import { gate } from "./permissions.ts";
import { validatePilotAction, type ConfirmGate, type PilotAction } from "./skydive.ts";

export type RemoteState = "ok" | "not-paired" | "unreachable" | "needs-confirm" | "human-only" | "queued" | "error";
export interface RemoteResult {
  ok: boolean;
  state: RemoteState;
  surface: string;
  detail: string;
  data?: unknown;
  checkpoint?: { id: string; kind: string; summary: string; expiresAtMs: number };
}

type FetchFn = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) =>
  Promise<{ status: number; json(): Promise<unknown> }>;

export interface RemoteConfig {
  windowsBaseUrl?: string;
  windowsToken?: string;
  backendBaseUrl?: string;
  backendAdminToken?: string;
  androidDeviceId?: string;
}

export function remoteConfigFromEnv(env: NodeJS.ProcessEnv = process.env): RemoteConfig {
  return {
    windowsBaseUrl: env.SANREMES_WINDOWS_AGENT_URL || "http://127.0.0.1:8765",
    windowsToken: env.SANREMES_WINDOWS_AGENT_TOKEN || undefined,
    backendBaseUrl: env.SANREMES_MACHI_BACKEND_URL || "http://127.0.0.1:8766",
    backendAdminToken: env.SANREMES_MACHI_BACKEND_ADMIN_TOKEN || undefined,
    androidDeviceId: env.SANREMES_ANDROID_DEVICE_ID || undefined,
  };
}

function baseUrl(raw: string | undefined, surface: string): { url?: string; error?: string } {
  if (!raw) return { error: `${surface} agent URL not configured` };
  try {
    const url = new URL(raw);
    if (url.username || url.password) return { error: "agent URL must not embed credentials" };
    if (url.protocol !== "http:" && url.protocol !== "https:") return { error: "agent URL must be http(s)" };
    return { url: raw.replace(/\/$/, "") };
  } catch { return { error: `${surface} agent URL is invalid` }; }
}

const DANGER_RE = /\b(send|delete|remove|order|buy|checkout|pay|payment|otp|password|publish|post|shutdown|restart)\b/i;

export class RemoteExecutor {
  private readonly cfg: RemoteConfig;
  private readonly confirms: ConfirmGate;
  private readonly assertAlive: () => void;
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;

  constructor(cfg: RemoteConfig, opts: { confirms: ConfirmGate; assertAlive: () => void; fetchFn?: FetchFn; now?: () => number }) {
    this.cfg = cfg;
    this.confirms = opts.confirms;
    this.assertAlive = opts.assertAlive;
    this.fetchFn = opts.fetchFn ?? ((url, init) => fetch(url, init) as ReturnType<FetchFn>);
    this.now = opts.now ?? Date.now;
  }

  private async call(url: string, token: string | undefined, method = "GET", body?: unknown): Promise<{ status: number; data: unknown }> {
    const res = await this.fetchFn(url, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(method !== "GET" ? { "x-machi-nonce": randomUUID(),
          "x-machi-timestamp": String(Math.floor(this.now() / 1000)) } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }

  private unreachable(surface: string, error: unknown): RemoteResult {
    return { ok: false, state: "unreachable", surface,
      detail: `${surface} agent unreachable (${redactSecrets(error instanceof Error ? error.message : String(error)).slice(0, 160)}). ` +
        (surface === "windows-uia"
          ? "Start it on the PC: python machi_agent.py in phone-agent/windows-agent, then pair."
          : "Start the backend (phone-agent/backend) and pair the phone; nothing was executed.") };
  }

  async health(surface: "windows-uia" | "android-accessibility"): Promise<RemoteResult> {
    this.assertAlive();
    const isWin = surface === "windows-uia";
    const base = baseUrl(isWin ? this.cfg.windowsBaseUrl : this.cfg.backendBaseUrl, surface);
    if (!base.url) return { ok: false, state: "not-paired", surface, detail: base.error! };
    try {
      const { status, data } = await this.call(`${base.url}/health`, undefined);
      if (status !== 200) return { ok: false, state: "error", surface, detail: `health returned HTTP ${status}` };
      const paired = isWin ? Boolean(this.cfg.windowsToken)
        : Boolean(this.cfg.backendAdminToken && this.cfg.androidDeviceId);
      return { ok: paired, state: paired ? "ok" : "not-paired", surface, data,
        detail: paired
          ? `${surface} agent reachable at ${base.url} and pairing token configured`
          : `${surface} agent reachable at ${base.url} but NOT paired: ` +
            (isWin ? "set SANREMES_WINDOWS_AGENT_TOKEN from the pairing flow (code shown on the PC)"
              : "set SANREMES_MACHI_BACKEND_ADMIN_TOKEN + SANREMES_ANDROID_DEVICE_ID after pairing the phone") };
    } catch (error) { return this.unreachable(surface, error); }
  }

  /** Map a validated Pilot action to the Windows agent's UIA endpoints. */
  static windowsRequest(action: PilotAction, confirmed: boolean): { path: string; body: Record<string, unknown> } | { error: string } {
    const a = action.action as UiaAction | { type: "navigate"; url: string } | { type: "key"; keys: string };
    switch (a.type) {
      case "click": return { path: "/ui/click", body: { target: a.target, confirm: confirmed } };
      case "type": return { path: "/ui/type", body: { target: a.target, text: a.text, confirm: confirmed } };
      case "scroll": return { path: "/ui/scroll", body: { direction: a.direction } };
      case "open-app": return { path: "/command", body: { text: `open ${a.app}`, confirm: confirmed } };
      case "navigate": return { path: "/command", body: { text: `open ${a.url}`, confirm: confirmed } };
      case "back": return { path: "/command", body: { text: "back", confirm: confirmed } };
      case "key": return { error: "raw key chords are not dispatched to the Windows agent; use click/type/scroll by element name" };
      case "wait": return { error: "wait is handled by the supervisor, not dispatched" };
      default: return { error: "unsupported action for windows-uia" };
    }
  }

  /** Map a validated Pilot action to a MACHI task-queue text command. */
  static androidTaskText(action: PilotAction): string | { error: string } {
    const a = action.action as UiaAction | { type: "navigate"; url: string } | { type: "key"; keys: string };
    switch (a.type) {
      case "click": return `click ${a.target}`;
      case "type": return a.target ? `type ${a.text} in ${a.target}` : `type ${a.text}`;
      case "scroll": return `scroll ${a.direction}`;
      case "open-app": return `open ${a.app}`;
      case "navigate": return `open ${a.url}`;
      case "back": return "back";
      case "key": return { error: "raw key chords are not queued for Android; use click/type/scroll by element name" };
      case "wait": return { error: "wait is handled by the supervisor, not queued" };
      default: return { error: "unsupported action for android-accessibility" };
    }
  }

  async dispatch(input: unknown, confirmId?: string): Promise<RemoteResult> {
    this.assertAlive();
    const validated = validatePilotAction(input);
    if (!validated.ok || !validated.action) {
      return { ok: false, state: "error", surface: "unknown", detail: validated.error ?? "invalid pilot action" };
    }
    const action = validated.action;
    const surface = action.surface;
    if (surface === "browser-dom") {
      return { ok: false, state: "error", surface, detail: "browser-dom runs in the Playwright executor, not the remote adapter" };
    }
    const text = JSON.stringify(action.action).toLowerCase();
    if (/\b(pay|payment|otp|password|pin|captcha)\b/.test(text)) {
      return { ok: false, state: "human-only", surface, detail: "payment/OTP/password/CAPTCHA are always done by the user; not dispatched" };
    }
    let confirmed = false;
    if (DANGER_RE.test(text)) {
      const kind = /\bdelete|remove\b/.test(text) ? "delete" : /\border|buy|checkout\b/.test(text) ? "order" : "send-message";
      if (gate({ kind, detail: surface }).decision === "human-only") {
        return { ok: false, state: "human-only", surface, detail: `${kind} is human-only` };
      }
      const payload = JSON.stringify(action);
      if (!confirmId) {
        const cp = this.confirms.request(kind, `${surface}: ${redactSecrets(payload).slice(0, 200)}`, payload, this.now());
        return { ok: false, state: "needs-confirm", surface,
          detail: `paused before ${kind} on ${surface}: approve checkpoint ${cp.id}, then re-dispatch the identical action with confirmId`,
          checkpoint: { id: cp.id, kind: cp.kind, summary: cp.summary, expiresAtMs: cp.expiresAtMs } };
      }
      if (!this.confirms.consume(confirmId, payload, this.now())) {
        return { ok: false, state: "needs-confirm", surface, detail: "confirmation missing/expired/used or payload changed; not dispatched" };
      }
      confirmed = true;
    }
    return surface === "windows-uia" ? this.dispatchWindows(action, confirmed) : this.dispatchAndroid(action, confirmed);
  }

  private async dispatchWindows(action: PilotAction, confirmed: boolean): Promise<RemoteResult> {
    const surface = "windows-uia";
    if (!this.cfg.windowsToken) {
      return { ok: false, state: "not-paired", surface,
        detail: "Windows agent not paired: run machi_agent.py on the PC, pair with the 6-digit code, set SANREMES_WINDOWS_AGENT_TOKEN. Nothing executed." };
    }
    const base = baseUrl(this.cfg.windowsBaseUrl, surface);
    if (!base.url) return { ok: false, state: "not-paired", surface, detail: base.error! };
    const req = RemoteExecutor.windowsRequest(action, confirmed);
    if ("error" in req) return { ok: false, state: "error", surface, detail: req.error };
    try {
      const { status, data } = await this.call(`${base.url}${req.path}`, this.cfg.windowsToken, "POST", req.body);
      const body = data as { ok?: boolean; error?: string; confirm_required?: boolean };
      if (status === 401 || status === 403) {
        return { ok: false, state: "not-paired", surface, detail: `Windows agent rejected the token/scope (HTTP ${status}); re-pair on the PC. Nothing executed.` };
      }
      if (body.confirm_required) {
        return { ok: false, state: "needs-confirm", surface, detail: "Windows agent itself demands confirmation for this target; approve and re-dispatch", data };
      }
      return { ok: status === 200 && body.ok !== false, state: status === 200 ? "ok" : "error", surface,
        detail: status === 200 ? "Windows UIA agent executed the action (its reply says which rung acted)" : `Windows agent HTTP ${status}: ${body.error ?? ""}`,
        data };
    } catch (error) { return this.unreachable(surface, error); }
  }

  private async dispatchAndroid(action: PilotAction, confirmed: boolean): Promise<RemoteResult> {
    const surface = action.surface;
    if (!this.cfg.backendAdminToken || !this.cfg.androidDeviceId) {
      return { ok: false, state: "not-paired", surface,
        detail: "Android not paired: pair the phone with the MACHI backend, then set SANREMES_MACHI_BACKEND_ADMIN_TOKEN + SANREMES_ANDROID_DEVICE_ID. Nothing queued." };
    }
    const base = baseUrl(this.cfg.backendBaseUrl, surface);
    if (!base.url) return { ok: false, state: "not-paired", surface, detail: base.error! };
    const taskText = RemoteExecutor.androidTaskText(action);
    if (typeof taskText !== "string") return { ok: false, state: "error", surface, detail: taskText.error };
    try {
      const { status, data } = await this.call(`${base.url}/tasks`, this.cfg.backendAdminToken, "POST",
        { device_id: this.cfg.androidDeviceId, text: taskText, confirm: confirmed });
      const body = data as { ok?: boolean; error?: string; task?: { id?: string; status?: string } };
      if (status === 401 || status === 403) {
        return { ok: false, state: "not-paired", surface, detail: `MACHI backend rejected the admin token (HTTP ${status}); nothing queued.` };
      }
      if (status !== 200 && status !== 201) {
        return { ok: false, state: "error", surface, detail: `backend HTTP ${status}: ${body.error ?? "task refused"}`, data };
      }
      return { ok: true, state: "queued", surface, data,
        detail: `task queued for the paired phone (id ${body.task?.id ?? "?"}, status ${body.task?.status ?? "queued"}); ` +
          "the phone's accessibility agent executes it — poll the task for the real result, queued is not done" };
    } catch (error) { return this.unreachable(surface, error); }
  }

  async androidTask(taskId: string): Promise<RemoteResult> {
    this.assertAlive();
    if (!this.cfg.backendAdminToken) return { ok: false, state: "not-paired", surface: "android-accessibility", detail: "backend admin token not configured" };
    const base = baseUrl(this.cfg.backendBaseUrl, "android-accessibility");
    if (!base.url) return { ok: false, state: "not-paired", surface: "android-accessibility", detail: base.error! };
    try {
      const { status, data } = await this.call(`${base.url}/tasks/${encodeURIComponent(taskId)}`, this.cfg.backendAdminToken);
      return { ok: status === 200, state: status === 200 ? "ok" : "error", surface: "android-accessibility",
        detail: status === 200 ? "task state from backend" : `backend HTTP ${status}`, data };
    } catch (error) { return this.unreachable("android-accessibility", error); }
  }

  async windowsScreen(): Promise<RemoteResult> {
    this.assertAlive();
    if (!this.cfg.windowsToken) return { ok: false, state: "not-paired", surface: "windows-uia", detail: "Windows agent not paired; no screen tree available" };
    const base = baseUrl(this.cfg.windowsBaseUrl, "windows-uia");
    if (!base.url) return { ok: false, state: "not-paired", surface: "windows-uia", detail: base.error! };
    try {
      const { status, data } = await this.call(`${base.url}/screen`, this.cfg.windowsToken);
      return { ok: status === 200, state: status === 200 ? "ok" : "error", surface: "windows-uia",
        detail: status === 200 ? "pruned UIA tree from the PC agent" : `Windows agent HTTP ${status}`, data };
    } catch (error) { return this.unreachable("windows-uia", error); }
  }
}
