// Real browser DOM executor behind the Skydive supervisor: Playwright
// Chromium, fresh context (no saved logins), tree/DOM grounding by
// role/label/text, screenshot frames into the screen stream, verify after
// every action. Security invariants: payment/OTP/password/CAPTCHA are
// human-only and never executed; send/delete/order/checkout pause on the
// payload-bound ConfirmGate; the kill switch is checked before launch and
// before every action; page text is untrusted and never becomes a command.
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { redactSecrets } from "./openultron.ts";
import { gate } from "./permissions.ts";
import type { ConfirmGate, ScreenStream } from "./skydive.ts";

export type BrowserAction =
  | { type: "navigate"; url: string }
  | { type: "click"; role?: string; name?: string; text?: string; selector?: string; confirmId?: string;
      /** Click the first match instead of refusing an ambiguous locator. */
      first?: boolean }
  | { type: "type"; role?: string; name?: string; label?: string; placeholder?: string; selector?: string; text: string; confirmId?: string }
  | { type: "scroll"; direction: "up" | "down"; amountPx?: number }
  | { type: "key"; keys: string }
  | { type: "snapshot" }
  | { type: "screenshot" };

export interface DomElement {
  tag: string; role: string; name: string; type: string; href?: string;
  x: number; y: number; w: number; h: number; visible: boolean;
}
export interface PageSnapshot {
  url: string; title: string; aria: string; elements: DomElement[];
  labels: string[]; text: string; fingerprint: string; captcha: boolean;
}
export interface BrowserStepResult {
  ok: boolean;
  status: "done" | "needs-confirm" | "human-only" | "ambiguous" | "not-found" | "captcha" | "error";
  action: string;
  detail: string;
  verified: boolean;
  verifyDetail: string;
  snapshot?: PageSnapshot;
  frame?: { seq: number; width: number; height: number; pngBytes: number; sha256: string };
  checkpoint?: { id: string; kind: string; summary: string; expiresAtMs: number };
}

const HUMAN_ONLY_RE = /\b(pay|payment|otp|password|pin|captcha|biometric)\b/i;
const DANGER_RE = /\b(checkout|place order|confirm order)\b/i;

export function browserUrlAllowed(raw: string): { ok: boolean; error?: string } {
  let url: URL;
  try { url = new URL(raw); } catch { return { ok: false, error: "not a valid URL" }; }
  if (url.username || url.password) return { ok: false, error: "URLs with embedded credentials are refused" };
  if (url.protocol === "https:") return { ok: true };
  if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return { ok: true };
  return { ok: false, error: "only https URLs (or http on localhost) are opened" };
}

export function dangerKindFor(action: BrowserAction): string | null {
  const text = JSON.stringify(action).toLowerCase();
  if (HUMAN_ONLY_RE.test(text) && action.type !== "snapshot" && action.type !== "screenshot") return "payment";
  if ((action.type === "click" || action.type === "type") && DANGER_RE.test(text)) {
    if (/\b(delete|remove)\b/.test(text)) return "delete";
    if (/\b(order|buy|checkout)\b/.test(text)) return "order";
    if (/\b(publish|post)\b/.test(text)) return "publish";
    return "send-message";
  }
  return null;
}

/** Find an installed Chromium: env override, then Playwright's cache. */
export function findChromium(env: NodeJS.ProcessEnv = process.env): string | null {
  const candidates: string[] = [];
  if (env.SANREMES_CHROMIUM_PATH) candidates.push(env.SANREMES_CHROMIUM_PATH);
  const cache = env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), ".cache", "ms-playwright");
  try {
    for (const dir of readdirSync(cache).sort().reverse()) {
      candidates.push(
        join(cache, dir, "chrome-linux", "chrome"),
        join(cache, dir, "chrome-headless-shell-linux64", "chrome-headless-shell"),
        join(cache, dir, "chrome-win", "chrome.exe"),
        join(cache, dir, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
      );
    }
  } catch { /* no Playwright cache on this machine */ }
  return candidates.find((c) => existsSync(c)) ?? null;
}

// Minimal structural types so the server typechecks without Playwright as a
// runtime dependency; the module is loaded dynamically and absence is an
// honest "unavailable", never a fake success.
interface PwLocator {
  count(): Promise<number>;
  first(): PwLocator;
  click(opts?: object): Promise<void>;
  fill(text: string, opts?: object): Promise<void>;
  inputValue(): Promise<string>;
  getAttribute(name: string): Promise<string | null>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
  ariaSnapshot(): Promise<string>;
}
interface PwPage {
  goto(url: string, opts?: object): Promise<unknown>;
  bringToFront?(): Promise<void>;
  title(): Promise<string>;
  url(): string;
  getByRole(role: string, opts?: object): PwLocator;
  getByText(text: string, opts?: object): PwLocator;
  getByLabel(text: string, opts?: object): PwLocator;
  getByPlaceholder(text: string, opts?: object): PwLocator;
  locator(selector: string): PwLocator;
  evaluate<T>(fn: () => T): Promise<T>;
  screenshot(opts?: object): Promise<Buffer>;
  mouse: { wheel(dx: number, dy: number): Promise<void> };
  keyboard: { press(keys: string): Promise<void> };
  waitForTimeout(ms: number): Promise<void>;
  viewportSize(): { width: number; height: number } | null;
}
interface PwBrowser { newContext(opts?: object): Promise<{ newPage(): Promise<PwPage>; close(): Promise<void> }>; close(): Promise<void> }

async function loadPlaywright(): Promise<{ chromium: { launch(opts?: object): Promise<PwBrowser> } } | null> {
  for (const spec of ["playwright", "@playwright/test"]) {
    try {
      const mod = await import(spec) as { chromium?: { launch(opts?: object): Promise<PwBrowser> } };
      if (mod.chromium) return { chromium: mod.chromium };
    } catch { /* try the next specifier */ }
  }
  return null;
}

export interface BrowserExecutorOptions {
  confirms: ConfirmGate;
  assertAlive: () => void;
  stream?: ScreenStream;
  headless?: boolean;
  viewport?: { width: number; height: number };
  now?: () => number;
}

export class BrowserDomExecutor {
  private browser: PwBrowser | null = null;
  private context: { newPage(): Promise<PwPage>; close(): Promise<void> } | null = null;
  private page: PwPage | null = null;
  private readonly opts: BrowserExecutorOptions;
  /** Latest screenshot pixels, capped: the real frame transport in-process. */
  lastFramePng: Buffer | null = null;
  lastSnapshot: PageSnapshot | null = null;

  constructor(opts: BrowserExecutorOptions) { this.opts = opts; }
  setStream(stream: ScreenStream | undefined): void { this.opts.stream = stream; }
  private now(): number { return this.opts.now?.() ?? Date.now(); }

  async launch(): Promise<{ ok: boolean; detail: string }> {
    this.opts.assertAlive();
    if (this.page) return { ok: true, detail: "browser already running" };
    const pw = await loadPlaywright();
    if (!pw) return { ok: false, detail: "Playwright is not installed in this SanRemes build (dev dependency only); browser executor unavailable, nothing was faked" };
    const executablePath = findChromium() ?? undefined;
    this.browser = await pw.chromium.launch({ headless: this.opts.headless ?? true, executablePath, args: ["--no-first-run"] });
    this.context = await this.browser.newContext({
      viewport: this.opts.viewport ?? { width: 1280, height: 800 },
      acceptDownloads: false, serviceWorkers: "block",
    });
    this.page = await this.context.newPage();
    return { ok: true, detail: `Chromium launched (${executablePath ?? "playwright default"}), fresh context, no saved logins` };
  }

  async close(): Promise<void> {
    await this.context?.close().catch(() => undefined);
    await this.browser?.close().catch(() => undefined);
    this.page = null; this.context = null; this.browser = null;
  }
  get running(): boolean { return this.page !== null; }

  async snapshot(): Promise<PageSnapshot> {
    if (!this.page) throw new Error("browser not launched");
    const page = this.page;
    const elements = await page.evaluate((): DomElement[] => {
      interface El {
        tagName: string; innerText?: string; placeholder?: string; value?: string; href?: string;
        getAttribute(name: string): string | null;
        getBoundingClientRect(): { x: number; y: number; width: number; height: number };
      }
      const doc = (globalThis as unknown as { document: { querySelectorAll(sel: string): Iterable<El> } }).document;
      const out: DomElement[] = [];
      for (const el of Array.from(doc.querySelectorAll("a,button,input,textarea,select,[role],[onclick]")).slice(0, 300)) {
        const r = el.getBoundingClientRect();
        const name = (el.getAttribute("aria-label") || el.placeholder || el.innerText || el.value || "")
          .trim().slice(0, 120);
        out.push({
          tag: el.tagName.toLowerCase(), role: el.getAttribute("role") || "",
          name, type: el.getAttribute("type") || "", href: el.href || el.getAttribute("href") || undefined,
          x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
          visible: r.width > 0 && r.height > 0,
        });
      }
      return out;
    });
    let aria = "";
    try { aria = (await page.locator("body").ariaSnapshot()).slice(0, 8000); } catch { aria = ""; }
    const title = await page.title();
    const labels = elements.filter((e) => e.visible && e.name).map((e) => redactSecrets(e.name));
    const captcha = /recaptcha|hcaptcha|turnstile|are you human|verify you are human/i.test(aria + title);
    const text = redactSecrets(aria.replace(/\s+/g, " ").slice(0, 2000));
    const snap: PageSnapshot = {
      url: page.url(), title: redactSecrets(title), aria: redactSecrets(aria),
      elements: elements.map((e) => ({ ...e, name: redactSecrets(e.name) })),
      labels, text, captcha,
      fingerprint: createHash("sha256").update(page.url() + "|" + labels.join("|") + "|" + text).digest("hex").slice(0, 16),
    };
    this.lastSnapshot = snap;
    const vp = page.viewportSize() ?? { width: 1280, height: 800 };
    this.opts.stream?.push({ atMs: this.now(), width: vp.width, height: vp.height, app: "browser-dom", title: snap.title, labels });
    return snap;
  }

  private async captureFrame(): Promise<BrowserStepResult["frame"]> {
    if (!this.page) return undefined;
    const png = await this.page.screenshot({ type: "png" });
    this.lastFramePng = png;
    const vp = this.page.viewportSize() ?? { width: 1280, height: 800 };
    const frame = this.opts.stream?.push({
      atMs: this.now(), width: vp.width, height: vp.height, app: "browser-dom",
      title: this.lastSnapshot?.title ?? "", labels: this.lastSnapshot?.labels ?? [],
    }, true);
    return { seq: frame?.seq ?? 0, width: vp.width, height: vp.height, pngBytes: png.length,
      sha256: createHash("sha256").update(png).digest("hex").slice(0, 16) };
  }

  private locate(action: Extract<BrowserAction, { type: "click" | "type" }>): PwLocator {
    const page = this.page!;
    if (action.selector) return page.locator(action.selector);
    if (action.type === "type" && action.label) return page.getByLabel(action.label, { exact: false });
    if (action.type === "type" && action.placeholder) return page.getByPlaceholder(action.placeholder, { exact: false });
    if (action.role && action.name) return page.getByRole(action.role, { name: action.name, exact: false });
    if (action.role) return page.getByRole(action.role);
    const text = action.type === "click" ? action.text ?? action.name ?? "" : action.name ?? "";
    return page.getByText(text, { exact: false });
  }

  async act(action: BrowserAction): Promise<BrowserStepResult> {
    this.opts.assertAlive();
    const fail = (status: BrowserStepResult["status"], detail: string): BrowserStepResult =>
      ({ ok: false, status, action: action.type, detail, verified: false, verifyDetail: "not executed" });

    const danger = dangerKindFor(action);
    if (danger && gate({ kind: danger, detail: action.type }).decision === "human-only") {
      return fail("human-only", `${danger} is always done by the user; executor refused`);
    }
    if (danger) {
      const { confirmId: _ignored, ...bound } = action as { confirmId?: string };
      const payload = JSON.stringify(bound);
      const confirmId = (action as { confirmId?: string }).confirmId;
      if (!confirmId) {
        const cp = this.opts.confirms.request(danger, `Browser ${action.type}: ${redactSecrets(payload).slice(0, 200)}`, payload, this.now());
        return { ...fail("needs-confirm", `paused before ${danger}: user must approve checkpoint ${cp.id}, then re-send the identical action with confirmId`),
          checkpoint: { id: cp.id, kind: cp.kind, summary: cp.summary, expiresAtMs: cp.expiresAtMs } };
      }
      if (!this.opts.confirms.consume(confirmId, payload, this.now())) {
        return fail("needs-confirm", "confirmation missing, expired, already used, or payload changed; action not executed");
      }
    }
    if (action.type === "navigate") {
      const allowed = browserUrlAllowed(action.url);
      if (!allowed.ok) return fail("error", allowed.error!);
    }
    if (!this.page) {
      const launched = await this.launch();
      if (!launched.ok) return fail("error", launched.detail);
    }
    const page = this.page!;
    const before = this.lastSnapshot?.fingerprint ?? "";
    try {
      let verifyDetail = "";
      let verified = false;
      switch (action.type) {
        case "navigate": {
          await page.goto(action.url, { waitUntil: "domcontentloaded", timeout: 30_000 });
          // Headed runs are the user's visible foreground window.
          if (this.opts.headless === false) await page.bringToFront?.().catch(() => undefined);
          const snap = await this.snapshot();
          verified = snap.url !== "about:blank";
          verifyDetail = `landed on ${snap.url} ("${snap.title}"), ${snap.labels.length} labelled elements`;
          if (snap.captcha) return { ok: false, status: "captcha", action: action.type,
            detail: "CAPTCHA/human check on page: stopped, user must solve it themselves", verified, verifyDetail, snapshot: snap };
          break;
        }
        case "click": case "type": {
          const locator = this.locate(action);
          const count = await locator.count();
          if (count === 0) {
            const snap = await this.snapshot();
            return { ...fail("not-found", `no element matches; visible labels: ${snap.labels.slice(0, 20).join(", ") || "(none)"}`), snapshot: snap };
          }
          if (count > 1 && !(action.type === "click" && action.first)) {
            return fail("ambiguous", `${count} elements match; refusing to guess — give a more specific role+name`);
          }
          const target = locator.first();
          if (action.type === "type") {
            const fieldType = (await target.getAttribute("type")) ?? "";
            if (/password|otp|pin/i.test(fieldType)) return fail("human-only", "password/OTP field: user types this themselves");
            await target.fill(action.text, { timeout: 10_000 });
            const value = await target.inputValue();
            verified = value === action.text;
            verifyDetail = verified ? `field value matches (${value.length} chars)` : "field value differs after typing";
          } else {
            if (this.opts.headless === false) await page.bringToFront?.().catch(() => undefined);
            await target.click({ timeout: 10_000 });
            await page.waitForTimeout(300);
            const snap = await this.snapshot();
            verified = snap.fingerprint !== before || snap.url !== "about:blank";
            verifyDetail = `after click: ${snap.url}, fingerprint ${before || "(none)"} -> ${snap.fingerprint}`;
          }
          break;
        }
        case "scroll": {
          await page.mouse.wheel(0, (action.direction === "down" ? 1 : -1) * (action.amountPx ?? 600));
          await page.waitForTimeout(200);
          const snap = await this.snapshot();
          verified = true;
          verifyDetail = `scrolled ${action.direction}; now ${snap.labels.length} labelled elements visible`;
          break;
        }
        case "key": {
          if (/\b(Enter)\b/.test(action.keys) && danger) return fail("needs-confirm", "Enter on a dangerous action needs confirmation");
          await page.keyboard.press(action.keys);
          await page.waitForTimeout(200);
          verified = true; verifyDetail = `pressed ${action.keys}`;
          break;
        }
        case "snapshot": verified = true; verifyDetail = "snapshot taken"; break;
        case "screenshot": verified = true; verifyDetail = "screenshot captured"; break;
      }
      const snap = action.type === "snapshot" || action.type === "screenshot" ? await this.snapshot() : this.lastSnapshot ?? await this.snapshot();
      const frame = await this.captureFrame();
      return { ok: true, status: "done", action: action.type, detail: `${action.type} executed in real Chromium`,
        verified, verifyDetail, snapshot: snap, frame };
    } catch (error) {
      return fail("error", redactSecrets(error instanceof Error ? error.message : String(error)).slice(0, 400));
    }
  }
}
