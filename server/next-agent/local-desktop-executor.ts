// Local desktop executor: the SanRemes server already runs on the user's
// own PC, so desktop actions need no pairing and no separate agent. On
// Windows each action runs one PowerShell script (UIAutomation for
// click-by-name/type, SendKeys for typing/keys, mouse_event for scroll and
// click fallback) via child_process. The action payload travels base64 in
// an environment variable, never interpolated into the script text, so a
// target/text value cannot become PowerShell code. Off Windows this hand
// reports unavailable once and the composite falls back to the paired
// MACHI remote agent. Safety gates mirror remote-executor.ts exactly:
// payment/OTP/password/CAPTCHA human-only, checkout/order/delete pause on
// the payload-bound ConfirmGate; the Freefall session gate runs before it.
import { spawn } from "node:child_process";
import { win32 as winPath } from "node:path";
import { redactSecrets } from "./openultron.ts";
import { gate } from "./permissions.ts";
import { validatePilotAction, type ConfirmGate } from "./skydive.ts";
import type { RemoteResult } from "./remote-executor.ts";

export type LocalDesktopAction =
  | { type: "click"; target: string }
  | { type: "type"; target: string; text: string }
  | { type: "scroll"; direction: "up" | "down" }
  | { type: "open-app"; app: string }
  | { type: "navigate"; url: string }
  | { type: "key"; keys: string }
  | { type: "back" }
  | { type: "wait"; ms: number };

export interface SpawnResult { code: number | null; stdout: string; stderr: string }
export type SpawnFn = (
  command: string, args: string[], env: NodeJS.ProcessEnv,
) => Promise<SpawnResult>;

const APP_COMMANDS: Record<string, string> = {
  chrome: "chrome.exe", "google chrome": "chrome.exe",
  edge: "msedge.exe", "microsoft edge": "msedge.exe",
  notepad: "notepad.exe", calculator: "calc.exe", calc: "calc.exe",
  explorer: "explorer.exe", "file explorer": "explorer.exe",
  settings: "ms-settings:", paint: "mspaint.exe",
  terminal: "wt.exe", "windows terminal": "wt.exe",
  word: "winword.exe", excel: "excel.exe", powerpoint: "powerpnt.exe",
  spotify: "spotify.exe", whatsapp: "whatsapp:", telegram: "telegram.exe",
  vscode: "code.exe", "visual studio code": "code.exe",
};

/** Start-Process target for an app name, or null when the name is not a
 *  plain app name (anything shell-shaped is refused, never executed). */
export function appCommand(app: string): string | null {
  const name = app.trim().toLowerCase();
  if (APP_COMMANDS[name]) return APP_COMMANDS[name];
  if (name.startsWith("https://")) return app.trim();
  if (/^[a-z0-9][a-z0-9 ._-]{0,60}$/.test(name)) {
    return name.endsWith(".exe") ? name : `${name.replace(/\s+/g, "")}.exe`;
  }
  return null;
}

/** SendKeys escape: +^%~(){}[] are modifiers/grouping in SendKeys syntax. */
export function escapeSendKeys(text: string): string {
  return text.replace(/([+^%~(){}[\]])/g, "{$1}");
}

const KEY_NAMES: Record<string, string> = {
  enter: "{ENTER}", return: "{ENTER}", esc: "{ESC}", escape: "{ESC}",
  tab: "{TAB}", space: " ", backspace: "{BACKSPACE}", delete: "{DELETE}",
  del: "{DELETE}", home: "{HOME}", end: "{END}",
  pageup: "{PGUP}", pagedown: "{PGDN}",
  up: "{UP}", down: "{DOWN}", left: "{LEFT}", right: "{RIGHT}",
  arrowup: "{UP}", arrowdown: "{DOWN}", arrowleft: "{LEFT}", arrowright: "{RIGHT}",
  f1: "{F1}", f2: "{F2}", f3: "{F3}", f4: "{F4}", f5: "{F5}", f6: "{F6}",
  f7: "{F7}", f8: "{F8}", f9: "{F9}", f10: "{F10}", f11: "{F11}", f12: "{F12}",
};

/** "ctrl+t" / "Alt+ArrowLeft" / "Enter" -> SendKeys, or null on a chord
 *  this executor does not know how to send safely. */
export function sendKeysFor(keys: string): string | null {
  const parts = keys.trim().toLowerCase().split("+").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  let prefix = "";
  for (const part of parts.slice(0, -1)) {
    if (part === "ctrl" || part === "control") prefix += "^";
    else if (part === "alt") prefix += "%";
    else if (part === "shift") prefix += "+";
    else return null;
  }
  const last = parts[parts.length - 1]!;
  if (KEY_NAMES[last]) return prefix + KEY_NAMES[last];
  if (/^[a-z0-9]$/.test(last)) return prefix + last;
  return null;
}

const PS_PREAMBLE = `
$ErrorActionPreference = 'Stop'
$payload = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:SANREMES_FF_PAYLOAD)) | ConvertFrom-Json
function Emit($ok, $detail) { @{ ok = [bool]$ok; detail = [string]$detail } | ConvertTo-Json -Compress }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SanRemesMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, int data, UIntPtr extra);
}
"@
function Find-ByName($target) {
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,
    [System.Windows.Automation.Condition]::TrueCondition)
  $exact = $null; $contains = $null
  foreach ($el in $all) {
    try {
      $name = $el.Current.Name
      if (-not $name -or $el.Current.IsOffscreen -or -not $el.Current.IsEnabled) { continue }
      if ($name -ieq $target) { $exact = $el; break }
      if (-not $contains -and $name.IndexOf($target, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $contains = $el }
    } catch { continue }
  }
  if ($exact) { return $exact }
  return $contains
}
`;

const PS_BODIES: Record<LocalDesktopAction["type"], string> = {
  "open-app": `
try { Start-Process $payload.command; Emit $true "opened $($payload.app) ($($payload.command))" }
catch { Emit $false "could not open $($payload.app): $($_.Exception.Message)"; exit 1 }`,
  navigate: `
try { Start-Process $payload.url; Emit $true "opened $($payload.url) in the default browser" }
catch { Emit $false "could not open $($payload.url): $($_.Exception.Message)"; exit 1 }`,
  click: `
$el = Find-ByName $payload.target
if (-not $el) { Emit $false "no visible element named '$($payload.target)' on the desktop"; exit 2 }
$name = $el.Current.Name
$invoke = $null; $select = $null; $toggle = $null
if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
  $invoke.Invoke(); Emit $true "clicked '$name' via UIA InvokePattern"; exit 0 }
if ($el.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$select)) {
  $select.Select(); Emit $true "selected '$name' via UIA SelectionItemPattern"; exit 0 }
if ($el.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$toggle)) {
  $toggle.Toggle(); Emit $true "toggled '$name' via UIA TogglePattern"; exit 0 }
$r = $el.Current.BoundingRectangle
$x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
[SanRemesMouse]::SetCursorPos($x, $y) | Out-Null
Start-Sleep -Milliseconds 80
[SanRemesMouse]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
[SanRemesMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Emit $true "clicked '$name' at $x,$y via mouse_event"`,
  type: `
if ($payload.target) {
  $el = Find-ByName $payload.target
  if (-not $el) { Emit $false "no visible element named '$($payload.target)' to type into"; exit 2 }
  try { $el.SetFocus() } catch {}
  $value = $null
  if ($el.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$value) -and -not $value.Current.IsReadOnly) {
    $value.SetValue($payload.text); Emit $true "typed into '$($el.Current.Name)' via UIA ValuePattern"; exit 0 }
}
[System.Windows.Forms.SendKeys]::SendWait($payload.sendKeys)
Emit $true "typed via SendKeys into the focused field"`,
  scroll: `
$delta = if ($payload.direction -eq 'down') { -600 } else { 600 }
[SanRemesMouse]::mouse_event(0x0800, 0, 0, $delta, [UIntPtr]::Zero)
Emit $true "scrolled $($payload.direction) via mouse_event wheel"`,
  key: `
[System.Windows.Forms.SendKeys]::SendWait($payload.sendKeys)
Emit $true "pressed $($payload.keys) via SendKeys"`,
  back: `
[System.Windows.Forms.SendKeys]::SendWait('%{LEFT}')
Emit $true "pressed Alt+Left via SendKeys"`,
  wait: `Emit $true "waited"`,
};

export function buildPowerShellScript(action: LocalDesktopAction): string {
  return PS_PREAMBLE + PS_BODIES[action.type];
}

/** JSON payload handed to the script through the environment. */
export function powerShellPayload(action: LocalDesktopAction): Record<string, unknown> {
  switch (action.type) {
    case "open-app": return { app: action.app, command: appCommand(action.app) };
    case "navigate": return { url: action.url };
    case "click": return { target: action.target };
    case "type": return { target: action.target, text: action.text, sendKeys: escapeSendKeys(action.text) };
    case "scroll": return { direction: action.direction };
    case "key": return { keys: action.keys, sendKeys: sendKeysFor(action.keys) };
    case "back": return {};
    case "wait": return { ms: action.ms };
  }
}

export function powershellPath(env: NodeJS.ProcessEnv = process.env): string {
  return winPath.join(env.SystemRoot || "C:\\Windows",
    "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

function defaultSpawn(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, windowsHide: true });
    let stdout = ""; let stderr = "";
    const timer = setTimeout(() => child.kill(), 20_000);
    child.stdout?.on("data", (d: Buffer) => { stdout += d.toString(); });
    child.stderr?.on("data", (d: Buffer) => { stderr += d.toString(); });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("close", (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

const DANGER_RE = /\b(checkout|place order|confirm order)\b/i;

export interface LocalDesktopOptions {
  confirms: ConfirmGate;
  assertAlive: () => void;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  spawnFn?: SpawnFn;
  now?: () => number;
}

/** Same dispatch shape as RemoteExecutor, so the composite can treat the
 *  local hand and the paired MACHI hand interchangeably. */
export class LocalDesktopExecutor {
  private readonly opts: LocalDesktopOptions;
  /** Cached unavailability (wrong OS / no PowerShell): fail once, instantly. */
  private unavailable: string | null = null;

  constructor(opts: LocalDesktopOptions) { this.opts = opts; }
  private platform(): NodeJS.Platform { return this.opts.platform ?? process.platform; }
  private now(): number { return this.opts.now?.() ?? Date.now(); }
  get available(): boolean { return this.platform() === "win32" && !this.unavailable; }

  async dispatch(input: unknown, confirmId?: string): Promise<RemoteResult> {
    this.opts.assertAlive();
    const surface = "local-desktop";
    const action = this.toAction(input);
    if ("error" in action) return { ok: false, state: "error", surface, detail: action.error };
    const text = JSON.stringify(action).toLowerCase();
    if (/\b(pay|payment|otp|password|pin|captcha)\b/.test(text)) {
      return { ok: false, state: "human-only", surface,
        detail: "payment/OTP/password/CAPTCHA are always done by the user; not executed" };
    }
    if (DANGER_RE.test(text)) {
      const kind = /\bdelete|remove\b/.test(text) ? "delete" : /\border|buy|checkout\b/.test(text) ? "order" : "send-message";
      if (gate({ kind, detail: surface }).decision === "human-only") {
        return { ok: false, state: "human-only", surface, detail: `${kind} is human-only` };
      }
      const payload = JSON.stringify(action);
      if (!confirmId) {
        const cp = this.opts.confirms.request(kind, `${surface}: ${redactSecrets(payload).slice(0, 200)}`, payload, this.now());
        return { ok: false, state: "needs-confirm", surface,
          detail: `paused before ${kind} on ${surface}: approve checkpoint ${cp.id}, then re-dispatch the identical action with confirmId`,
          checkpoint: { id: cp.id, kind: cp.kind, summary: cp.summary, expiresAtMs: cp.expiresAtMs } };
      }
      if (!this.opts.confirms.consume(confirmId, payload, this.now())) {
        return { ok: false, state: "needs-confirm", surface,
          detail: "confirmation missing/expired/used or payload changed; not executed" };
      }
    }
    return this.run(action);
  }

  /** Accept the composite's windows-uia pilot shape plus raw key chords. */
  private toAction(input: unknown): LocalDesktopAction | { error: string } {
    const record = (input ?? {}) as { surface?: unknown; action?: { type?: unknown } };
    if (record.action?.type === "key") {
      const keys = (record.action as { keys?: unknown }).keys;
      if (typeof keys !== "string" || !sendKeysFor(keys)) {
        return { error: `key chord ${JSON.stringify(keys)} cannot be sent safely` };
      }
      return { type: "key", keys };
    }
    const validated = validatePilotAction(input);
    if (!validated.ok || !validated.action) {
      return { error: validated.error ?? "invalid pilot action" };
    }
    const a = validated.action.action as LocalDesktopAction;
    if (a.type === "open-app" && !appCommand(a.app)) {
      return { error: `app name ${JSON.stringify(a.app)} is not a plain app name; refused` };
    }
    if (a.type === "navigate" && !a.url.startsWith("https://")) {
      return { error: "only https URLs are opened on the desktop" };
    }
    return a;
  }

  private async run(action: LocalDesktopAction): Promise<RemoteResult> {
    const surface = "local-desktop";
    if (this.platform() !== "win32") {
      return { ok: false, state: "error", surface,
        detail: `local desktop executor unavailable on ${this.platform()} (Windows UIA runs on the user's PC); nothing executed` };
    }
    if (this.unavailable) return { ok: false, state: "error", surface, detail: this.unavailable };
    if (action.type === "wait") {
      await new Promise((resolve) => setTimeout(resolve, Math.min(action.ms, 10_000)));
      return { ok: true, state: "ok", surface, detail: `waited ${action.ms}ms` };
    }
    const env = { ...(this.opts.env ?? process.env),
      SANREMES_FF_PAYLOAD: Buffer.from(JSON.stringify(powerShellPayload(action)), "utf8").toString("base64") };
    const script = buildPowerShellScript(action);
    const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
      "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
    let result: SpawnResult;
    try {
      result = await (this.opts.spawnFn ?? defaultSpawn)(powershellPath(env), args, env);
    } catch (error) {
      this.unavailable = `local desktop executor unavailable: PowerShell could not start (${redactSecrets(error instanceof Error ? error.message : String(error)).slice(0, 160)}); nothing executed`;
      return { ok: false, state: "error", surface, detail: this.unavailable };
    }
    const lines = result.stdout.trim().split(/\r?\n/).filter(Boolean);
    let parsed: { ok?: boolean; detail?: string } | null = null;
    try { parsed = JSON.parse(lines[lines.length - 1] ?? "") as { ok?: boolean; detail?: string }; }
    catch { parsed = null; }
    if (parsed && typeof parsed.ok === "boolean") {
      return { ok: parsed.ok, state: parsed.ok ? "ok" : "error", surface,
        detail: redactSecrets(String(parsed.detail ?? "")).slice(0, 300) };
    }
    const detail = redactSecrets((result.stderr || result.stdout || `PowerShell exited ${result.code}`).trim()).slice(0, 300);
    return { ok: false, state: "error", surface,
      detail: `local desktop ${action.type} failed: ${detail}` };
  }
}
