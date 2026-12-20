// Real executor for Freefall drive/background modes, composed from the
// existing hands: browser DOM (Playwright Chromium) for web actions and
// the Windows UIA agent (MACHI, paired over LAN) for desktop apps.
// Security invariant: this adapter only runs commands FreefallSession has
// already gated (mode + ConfirmGate + human-only payment/OTP/password);
// the underlying executors re-check their own gates, so a risky command
// can pause twice but never slips through ungated.
import type { BrowserAction, BrowserStepResult } from "./browser-executor.ts";
import type { FreefallCommand, FreefallExecutor, FreefallMode } from "./freefall.ts";
import type { RemoteResult } from "./remote-executor.ts";

export interface BrowserHands {
  readonly running: boolean;
  act(action: BrowserAction): Promise<BrowserStepResult>;
}
export interface WindowsHands {
  dispatch(input: unknown, confirmId?: string): Promise<RemoteResult>;
}

export const FIRST_VIDEO_TARGET = "first video";
const FIRST_VIDEO_SELECTOR =
  "ytd-rich-item-renderer a#thumbnail, ytd-video-renderer a#thumbnail, a#video-title-link";

export function toBrowserAction(cmd: FreefallCommand): BrowserAction | null {
  switch (cmd.type) {
    case "navigate": return { type: "navigate", url: cmd.url };
    case "click":
      return cmd.target.trim().toLowerCase() === FIRST_VIDEO_TARGET
        ? { type: "click", selector: FIRST_VIDEO_SELECTOR, first: true }
        : { type: "click", text: cmd.target };
    case "type": return { type: "type", name: cmd.target, text: cmd.text };
    case "scroll": return { type: "scroll", direction: cmd.direction };
    case "key": return { type: "key", keys: cmd.keys };
    case "back": return { type: "key", keys: "Alt+ArrowLeft" };
    default: return null;
  }
}

export function toWindowsPilot(cmd: FreefallCommand): Record<string, unknown> | null {
  switch (cmd.type) {
    case "click": return { surface: "windows-uia", action: { type: "click", target: cmd.target } };
    case "type": return { surface: "windows-uia", action: { type: "type", target: cmd.target, text: cmd.text } };
    case "scroll": return { surface: "windows-uia", action: { type: "scroll", direction: cmd.direction } };
    case "open-app": return { surface: "windows-uia", action: { type: "open-app", app: cmd.app } };
    case "navigate": return { surface: "windows-uia", action: { type: "navigate", url: cmd.url } };
    case "back": return { surface: "windows-uia", action: { type: "back" } };
    case "wait": return { surface: "windows-uia", action: { type: "wait", ms: cmd.ms } };
    default: return null;
  }
}

/**
 * Routing: open-app always goes to Windows UIA. Web commands go to the
 * browser when it is running or the command is navigate; otherwise they
 * go to Windows UIA (the desktop the user is looking at). If the chosen
 * hand reports not-paired/unavailable for a click/type/scroll, the other
 * hand gets one try — an honest failure from both is reported as such.
 */
export class CompositeFreefallExecutor implements FreefallExecutor {
  readonly name = "browser-dom+windows-uia";
  readonly backgroundCapable = true;
  private readonly browser: () => BrowserHands;
  private readonly windows: () => WindowsHands;

  constructor(deps: { browser: () => BrowserHands; windows: () => WindowsHands }) {
    this.browser = deps.browser;
    this.windows = deps.windows;
  }

  private async viaBrowser(cmd: FreefallCommand): Promise<{ ok: boolean; detail: string }> {
    const action = toBrowserAction(cmd);
    if (!action) return { ok: false, detail: `browser DOM cannot run ${cmd.type}` };
    const r = await this.browser().act(action);
    // "First video" only counts as played on a watch page; anything else
    // is a verified failure, which the session replans (bounded retries).
    if (r.ok && cmd.type === "click"
      && cmd.target.trim().toLowerCase() === FIRST_VIDEO_TARGET) {
      const url = r.snapshot?.url ?? "";
      if (!/youtube\.com\/watch|youtu\.be\//.test(url)) {
        return { ok: false,
          detail: `browser-dom: click executed but verify failed: not on a YouTube watch page (${url || "no snapshot"})` };
      }
      return { ok: true, detail: `browser-dom: first video playing, verified watch page ${url}` };
    }
    return { ok: r.ok, detail: `browser-dom: ${r.detail} (${r.verifyDetail})` };
  }

  private async viaWindows(cmd: FreefallCommand): Promise<{ ok: boolean; detail: string }> {
    const pilot = toWindowsPilot(cmd);
    if (!pilot) return { ok: false, detail: `windows-uia cannot run ${cmd.type} (raw key chords are not dispatched)` };
    const r = await this.windows().dispatch(pilot);
    return { ok: r.ok, detail: `windows-uia: ${r.detail}` };
  }

  async execute(cmd: FreefallCommand, _mode: FreefallMode): Promise<{ ok: boolean; detail: string }> {
    if (cmd.type === "wait") {
      await new Promise((resolve) => setTimeout(resolve, Math.min(cmd.ms, 10_000)));
      return { ok: true, detail: `waited ${cmd.ms}ms` };
    }
    if (cmd.type === "open-app") return this.viaWindows(cmd);
    if (cmd.type === "key") {
      if (!this.browser().running) {
        return { ok: false, detail: "key chords need the browser running (navigate first); Windows agent refuses raw keys" };
      }
      return this.viaBrowser(cmd);
    }
    const browserFirst = cmd.type === "navigate" || this.browser().running;
    const first = browserFirst ? await this.viaBrowser(cmd) : await this.viaWindows(cmd);
    if (first.ok) return first;
    const unavailable = /not paired|unreachable|not installed|unavailable|xserver|headed browser/i.test(first.detail);
    if (!unavailable) return first;
    const second = browserFirst ? await this.viaWindows(cmd) : await this.viaBrowser(cmd);
    return second.ok ? second : { ok: false, detail: `${first.detail} | fallback: ${second.detail}` };
  }
}
