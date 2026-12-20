// Real executor for Freefall drive/background modes, composed from the
// hands that work out of the box on the user's own PC: browser DOM
// (playwright-core driving installed Chrome/Edge) for web actions and the
// local desktop executor (PowerShell UIAutomation, no pairing) for desktop
// apps. The paired MACHI remote agent is only a fallback when the local
// hand is unavailable. Security invariant: this adapter only runs commands
// FreefallSession has already gated (mode + ConfirmGate + human-only
// payment/OTP/password); the underlying executors re-check their own
// gates, so a risky command can pause twice but never slips through.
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

/** An executor that cannot run at all (not a real not-found/ambiguous):
 *  the other hands get one try each, and the session replans at most once. */
export const UNAVAILABLE_RE =
  /not paired|unreachable|not installed|unavailable|local desktop|playwright|powershell|xserver|headed browser|no executor/i;
export function isUnavailable(detail: string): boolean {
  return UNAVAILABLE_RE.test(detail);
}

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
    case "key": return { surface: "windows-uia", action: { type: "key", keys: cmd.keys } };
    case "back": return { surface: "windows-uia", action: { type: "back" } };
    case "wait": return { surface: "windows-uia", action: { type: "wait", ms: cmd.ms } };
    default: return null;
  }
}

/**
 * Routing: open-app goes to the local desktop first. Web commands go to
 * the browser when it is running or the command is navigate; otherwise to
 * the local desktop (the screen the user is looking at). A hand that
 * reports unavailable hands over to the next hand exactly once — browser,
 * local desktop, then the paired MACHI remote — never a retry loop. A
 * real failure (not-found, ambiguous, needs-confirm) is reported as-is.
 */
export class CompositeFreefallExecutor implements FreefallExecutor {
  readonly name = "browser-dom+local-desktop";
  readonly backgroundCapable = true;
  private readonly browser: () => BrowserHands;
  private readonly windows: () => WindowsHands;
  private readonly remote?: () => WindowsHands;

  constructor(deps: {
    browser: () => BrowserHands;
    /** Local desktop hand (no pairing). */
    windows: () => WindowsHands;
    /** Paired MACHI remote hand, fallback only. */
    remote?: () => WindowsHands;
  }) {
    this.browser = deps.browser;
    this.windows = deps.windows;
    this.remote = deps.remote;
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

  private async viaWindows(cmd: FreefallCommand, hand: () => WindowsHands, label: string)
    : Promise<{ ok: boolean; detail: string }> {
    const pilot = toWindowsPilot(cmd);
    if (!pilot) return { ok: false, detail: `${label} cannot run ${cmd.type}` };
    // Raw key chords are a local-desktop capability; the paired remote
    // agent refuses them, so do not dispatch keys there.
    if (cmd.type === "key" && label !== "local-desktop") {
      return { ok: false, detail: `${label} unavailable for raw key chords` };
    }
    const r = await hand().dispatch(pilot);
    return { ok: r.ok, detail: `${label}: ${r.detail}` };
  }

  async execute(cmd: FreefallCommand, _mode: FreefallMode): Promise<{ ok: boolean; detail: string }> {
    if (cmd.type === "wait") {
      await new Promise((resolve) => setTimeout(resolve, Math.min(cmd.ms, 10_000)));
      return { ok: true, detail: `waited ${cmd.ms}ms` };
    }
    const hands: Array<() => Promise<{ ok: boolean; detail: string }>> = [];
    const browserHand = () => this.viaBrowser(cmd);
    const localHand = () => this.viaWindows(cmd, this.windows, "local-desktop");
    const remoteHand = this.remote
      ? () => this.viaWindows(cmd, this.remote!, "windows-uia (paired MACHI)")
      : null;
    if (cmd.type === "open-app") {
      hands.push(localHand);
      if (remoteHand) hands.push(remoteHand);
    } else if (cmd.type === "key") {
      if (this.browser().running) hands.push(browserHand, localHand);
      else hands.push(localHand, browserHand);
      if (remoteHand) hands.push(remoteHand);
    } else if (cmd.type === "navigate" || this.browser().running) {
      hands.push(browserHand, localHand);
      if (remoteHand) hands.push(remoteHand);
    } else {
      hands.push(localHand, browserHand);
      if (remoteHand) hands.push(remoteHand);
    }
    const failures: string[] = [];
    for (const hand of hands) {
      const result = await hand();
      if (result.ok) return result;
      failures.push(result.detail);
      if (!isUnavailable(result.detail)) return result;
    }
    return { ok: false, detail: failures.join(" | fallback: ") };
  }
}
