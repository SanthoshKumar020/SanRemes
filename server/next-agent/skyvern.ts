// AI page commands + reusable browser workflows, original SanRemes code.
// Feature concepts inspired by Skyvern (https://github.com/Skyvern-AI/skyvern,
// AGPL-3.0); no Skyvern source is copied or linked — this is a clean-room
// implementation over SanRemes' own BrowserDomExecutor. Selector-first,
// deterministic second, pluggable model hook last: when no model is
// registered an ambiguous prompt is reported, never guessed. Existing
// gates are untouched: send/delete/order pause on the ConfirmGate inside
// the executor, payment/OTP/password/CAPTCHA stay human-only, and page
// text is untrusted data, never a command.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { browserUrlAllowed, type BrowserAction, type BrowserStepResult, type PageSnapshot } from "./browser-executor.ts";
import { redactSecrets } from "./openultron.ts";

export interface PageDriver {
  act(action: BrowserAction): Promise<BrowserStepResult>;
  readonly lastSnapshot: PageSnapshot | null;
}

export type TaskKind = "primitive" | "validate" | "extract" | "act" | "run-task" | "workflow";

/** Cheapest sufficient command for a prompt (selector > validate > extract > act). */
export function classifyTask(prompt: string, opts: { selector?: string; reusable?: boolean } = {}): TaskKind {
  if (opts.selector) return "primitive";
  const p = prompt.toLowerCase();
  if (opts.reusable || /\b(every day|daily|workflow|repeat|each time)\b/.test(p)) return "workflow";
  if (/^(is|are|does|did|check if|verify (that|if)|has|have)\b/.test(p.trim())) return "validate";
  if (/\b(extract|scrape|list all|get all|what (is|are) the|read the)\b/.test(p)) return "extract";
  if (/\b(then|after that|and then|login.*and|sign in.*and)\b/.test(p) && p.length > 90) return "run-task";
  return "act";
}

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Best visible element for a target phrase; null when nothing clearly matches. */
export function matchElement(snapshot: PageSnapshot, target: string): { name: string; score: number } | null {
  const t = norm(target);
  if (!t) return null;
  let best: { name: string; score: number } | null = null;
  for (const el of snapshot.elements) {
    if (!el.visible || !el.name) continue;
    const n = norm(el.name);
    const score = n === t ? 1 : n.includes(t) ? 0.8 : t.includes(n) && n.length > 2 ? 0.6
      : t.split(" ").filter((w) => w.length > 2 && n.includes(w)).length / Math.max(1, t.split(" ").length) * 0.5;
    if (score >= 0.5 && (!best || score > best.score)) best = { name: el.name, score };
  }
  return best;
}

/** Deterministic prompt -> actions. Empty array = needs the model hook. */
export function parseActPrompt(prompt: string, snapshot?: PageSnapshot | null): BrowserAction[] {
  const p = prompt.trim();
  const url = p.match(/https?:\/\/[^\s"']+/)?.[0];
  if (url && /\b(open|go to|navigate|visit|load)\b/i.test(p)) return [{ type: "navigate", url }];
  const typeInto = p.match(/\b(?:type|enter|fill(?: in)?)\s+"([^"]+)"\s+(?:into|in|on)\s+(?:the\s+)?(.+?)(?:\s+field|\s+box)?$/i)
    ?? p.match(/\b(?:type|enter)\s+(.+?)\s+(?:into|in)\s+(?:the\s+)?(.+?)(?:\s+field|\s+box)?$/i);
  if (typeInto) {
    const target = snapshot ? matchElement(snapshot, typeInto[2]!)?.name ?? typeInto[2]!.trim() : typeInto[2]!.trim();
    return [{ type: "type", label: target, name: target, text: typeInto[1]!.trim() }];
  }
  const search = p.match(/\bsearch(?:\s+for)?\s+"?([^"]+?)"?$/i);
  if (search) {
    return [
      { type: "type", label: "Search", placeholder: "Search", name: "Search", text: search[1]!.trim() },
      { type: "key", keys: "Enter" },
    ];
  }
  const click = p.match(/\b(?:click|tap|press|select|choose|open)\s+(?:the\s+)?"?(.+?)"?(?:\s+button|\s+link|\s+tab)?$/i);
  if (click && !url) {
    const target = snapshot ? matchElement(snapshot, click[1]!)?.name ?? click[1]!.trim() : click[1]!.trim();
    return [{ type: "click", text: target, name: target }];
  }
  if (/\bscroll\s+down\b/i.test(p)) return [{ type: "scroll", direction: "down" }];
  if (/\bscroll\s+up\b/i.test(p)) return [{ type: "scroll", direction: "up" }];
  if (/\bpress\s+enter\b/i.test(p)) return [{ type: "key", keys: "Enter" }];
  return [];
}

export interface SchemaField { type: "string" | "number" | "boolean" | "array" | "object"; description?: string }
export type ExtractSchema = Record<string, SchemaField>;

function firstMatch(text: string, re: RegExp): string | null {
  return text.match(re)?.[0] ?? null;
}

/** Schema extraction from a snapshot without a model; missing fields stay null. */
export function extractFromSnapshot(
  snapshot: PageSnapshot, schema: ExtractSchema = {},
): { data: Record<string, unknown>; missing: string[]; source: "deterministic" } {
  const text = `${snapshot.title}\n${snapshot.text}\n${snapshot.labels.join("\n")}`;
  const links = snapshot.elements.filter((e) => e.href).map((e) => ({ text: e.name, href: e.href! }));
  const pick = (field: string): unknown => {
    const f = field.toLowerCase();
    if (/title|heading|name/.test(f)) return snapshot.title || null;
    if (/url|link$/.test(f)) return snapshot.url;
    if (/links|urls/.test(f)) return links;
    if (/email/.test(f)) return firstMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/);
    if (/phone|mobile|contact/.test(f)) return firstMatch(text, /\+?\d[\d\s-]{8,}\d/);
    if (/price|amount|cost|salary|ctc/.test(f)) {
      const m = text.match(/(?:₹|Rs\.?|\$)\s?[\d,]+(?:\.\d+)?(?:\s?(?:LPA|lakh|k))?/i);
      return m ? m[0] : null;
    }
    if (/date|deadline|posted/.test(f)) return firstMatch(text, /\b\d{1,2}[-/ ](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-/ ]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/i);
    if (/labels|buttons|options|items|list/.test(f)) return snapshot.labels.slice(0, 50);
    if (/text|summary|description|content/.test(f)) return snapshot.text.slice(0, 1000) || null;
    const labelled = snapshot.labels.find((l) => norm(l).includes(norm(field)));
    return labelled ?? null;
  };
  const data: Record<string, unknown> = {};
  const missing: string[] = [];
  for (const [field, spec] of Object.entries(schema)) {
    let value = pick(field);
    if (spec.type === "number" && typeof value === "string") {
      const n = Number(value.replace(/[^\d.]/g, ""));
      value = Number.isFinite(n) && value.replace(/[^\d.]/g, "") ? n : null;
    }
    if (spec.type === "array" && value !== null && !Array.isArray(value)) value = [value];
    data[field] = value;
    if (value === null || (Array.isArray(value) && value.length === 0)) missing.push(field);
  }
  if (Object.keys(schema).length === 0) {
    data.title = snapshot.title; data.url = snapshot.url; data.labels = snapshot.labels.slice(0, 50);
  }
  return { data, missing, source: "deterministic" };
}

/** Yes/no page check from snapshot evidence; negation flips the verdict. */
export function validateSnapshot(snapshot: PageSnapshot, prompt: string): { valid: boolean; evidence: string } {
  const hay = norm(`${snapshot.title} ${snapshot.text} ${snapshot.labels.join(" ")}`);
  const negated = /\b(not|no longer|isn't|aren't|doesn't|without)\b/i.test(prompt);
  const words = norm(prompt.replace(/^(is|are|does|did|check if|verify( that| if)?|has|have)\s+/i, ""))
    .split(" ").filter((w) => w.length > 2 && !["the", "page", "user", "there", "this", "that", "visible", "shown"].includes(w));
  const hits = words.filter((w) => hay.includes(w));
  const present = words.length > 0 && hits.length >= Math.ceil(words.length / 2);
  return {
    valid: negated ? !present : present,
    evidence: `matched ${hits.length}/${words.length} keywords (${hits.join(", ") || "none"}) on "${snapshot.title}" ${snapshot.url}`,
  };
}

export type SkyvernModelHook = (input: {
  kind: "act" | "extract" | "validate" | "prompt";
  prompt: string;
  snapshot: PageSnapshot | null;
  schema?: ExtractSchema;
}) => Promise<unknown>;

let modelHook: SkyvernModelHook | null = null;
/** Plug a real model (any provider) in as the AI fallback; none is bundled or faked. */
export function registerSkyvernModel(hook: SkyvernModelHook | null): void { modelHook = hook; }
export function skyvernModelRegistered(): boolean { return modelHook !== null; }

export interface ActResult {
  ok: boolean; via: "selector" | "deterministic" | "model" | "unavailable";
  steps: BrowserStepResult[]; detail: string;
}

export class AiPage {
  private readonly driver: PageDriver;
  constructor(driver: PageDriver) { this.driver = driver; }

  private async snapshot(): Promise<PageSnapshot | null> {
    if (this.driver.lastSnapshot) return this.driver.lastSnapshot;
    const r = await this.driver.act({ type: "snapshot" });
    return r.snapshot ?? this.driver.lastSnapshot;
  }

  /** page.act: selector first, deterministic parse second, model hook last. */
  async act(prompt: string, opts: { selector?: string; confirmId?: string } = {}): Promise<ActResult> {
    if (opts.selector) {
      const verb = /\b(type|enter|fill)\b/i.test(prompt) ? "type" : "click";
      const text = prompt.match(/"([^"]+)"/)?.[1] ?? "";
      const action: BrowserAction = verb === "type"
        ? { type: "type", selector: opts.selector, text, confirmId: opts.confirmId }
        : { type: "click", selector: opts.selector, confirmId: opts.confirmId };
      const step = await this.driver.act(action);
      return { ok: step.ok, via: "selector", steps: [step], detail: step.detail };
    }
    const snap = await this.snapshot().catch(() => null);
    let actions = parseActPrompt(prompt, snap);
    let via: ActResult["via"] = "deterministic";
    if (actions.length === 0 && modelHook) {
      const planned = await modelHook({ kind: "act", prompt, snapshot: snap });
      if (Array.isArray(planned)) actions = planned.filter(
        (a): a is BrowserAction => !!a && typeof a === "object" && typeof (a as BrowserAction).type === "string");
      via = "model";
    }
    if (actions.length === 0) {
      return { ok: false, via: "unavailable", steps: [],
        detail: "prompt not understood deterministically and no model hook is registered (registerSkyvernModel); nothing was guessed" };
    }
    const steps: BrowserStepResult[] = [];
    for (const action of actions) {
      const withConfirm = opts.confirmId && (action.type === "click" || action.type === "type")
        ? { ...action, confirmId: opts.confirmId } : action;
      const step = await this.driver.act(withConfirm);
      steps.push(step);
      if (!step.ok) return { ok: false, via, steps, detail: step.detail };
    }
    return { ok: true, via, steps, detail: `${actions.length} action(s) via ${via}, verified by executor` };
  }

  async extract(prompt: string, schema: ExtractSchema = {}): Promise<{
    ok: boolean; via: "deterministic" | "model" | "unavailable";
    data: Record<string, unknown>; missing: string[]; detail: string;
  }> {
    const snap = await this.snapshot();
    if (!snap) return { ok: false, via: "unavailable", data: {}, missing: Object.keys(schema), detail: "no page snapshot; navigate first" };
    const det = extractFromSnapshot(snap, schema);
    if (det.missing.length === 0) return { ok: true, via: "deterministic", ...det, detail: `extracted ${Object.keys(det.data).length} field(s) from page` };
    if (modelHook) {
      const modelled = await modelHook({ kind: "extract", prompt, snapshot: snap, schema });
      if (modelled && typeof modelled === "object") {
        const data = { ...det.data, ...(modelled as Record<string, unknown>) };
        const missing = Object.keys(schema).filter((k) => data[k] === null || data[k] === undefined);
        return { ok: missing.length === 0, via: "model", data, missing, detail: "deterministic + model hook extraction" };
      }
    }
    return { ok: false, via: "deterministic", ...det,
      detail: `missing ${det.missing.join(", ")} on page${modelHook ? "" : " and no model hook registered"}` };
  }

  async validate(prompt: string): Promise<{ valid: boolean; via: "deterministic" | "model"; evidence: string }> {
    const snap = await this.snapshot();
    if (!snap) return { valid: false, via: "deterministic", evidence: "no page snapshot; navigate first" };
    const det = validateSnapshot(snap, prompt);
    if (modelHook && /matched 0\//.test(det.evidence)) {
      const modelled = await modelHook({ kind: "validate", prompt, snapshot: snap });
      if (typeof modelled === "boolean") return { valid: modelled, via: "model", evidence: "model hook verdict over snapshot" };
    }
    return { ...det, via: "deterministic" };
  }

  /** page.prompt: arbitrary question over the page; deterministic extract without a model. */
  async prompt(prompt: string, schema: ExtractSchema = {}): Promise<{ ok: boolean; via: string; answer: unknown; detail: string }> {
    const snap = await this.snapshot().catch(() => null);
    if (modelHook) {
      const answer = await modelHook({ kind: "prompt", prompt, snapshot: snap, schema });
      return { ok: true, via: "model", answer, detail: "model hook answer over snapshot" };
    }
    if (!snap) return { ok: false, via: "unavailable", answer: null, detail: "no page and no model hook registered" };
    const det = extractFromSnapshot(snap, schema);
    return { ok: det.missing.length === 0, via: "deterministic", answer: det.data,
      detail: "no model hook registered; answered with deterministic page extraction" };
  }

  /**
   * Fill a form from a data object, matched by field label. Sensitive
   * fields (password/OTP/PIN/card/CVV) are never filled. Submit is a
   * separate explicit step and still passes the executor confirm gate.
   */
  async fillForm(data: Record<string, string>, opts: { submit?: boolean; confirmId?: string } = {}): Promise<{
    ok: boolean; filled: string[]; skipped: { field: string; reason: string }[]; submitted: boolean; detail: string;
  }> {
    const filled: string[] = [];
    const skipped: { field: string; reason: string }[] = [];
    const snap = await this.snapshot().catch(() => null);
    for (const [field, value] of Object.entries(data)) {
      if (/password|otp|pin|cvv|card|secret|token/i.test(field)) {
        skipped.push({ field, reason: "sensitive field: user types this themselves" });
        continue;
      }
      const label = snap ? matchElement(snap, field)?.name ?? field : field;
      const step = await this.driver.act({ type: "type", label, name: label, text: value });
      if (step.ok && step.verified) filled.push(field);
      else skipped.push({ field, reason: redactSecrets(step.detail).slice(0, 160) });
    }
    let submitted = false;
    if (opts.submit) {
      const step = await this.driver.act({ type: "click", text: "Submit", name: "Submit", confirmId: opts.confirmId });
      submitted = step.ok;
      if (!step.ok) return { ok: false, filled, skipped, submitted,
        detail: `filled ${filled.length}; submit paused/failed: ${step.detail}` };
    }
    return { ok: skipped.every((x) => x.reason.startsWith("sensitive")), filled, skipped, submitted,
      detail: `filled ${filled.length}/${Object.keys(data).length} field(s)${submitted ? ", submitted" : ", not submitted"}` };
  }
}

export interface DownloadResult {
  ok: boolean; path?: string; bytes?: number; sha256?: string; detail: string;
}

/** Download a file over https (or localhost http), size-capped, hashed. */
export async function downloadFile(
  url: string, dir: string,
  opts: { maxBytes?: number; fetchImpl?: typeof fetch; filename?: string } = {},
): Promise<DownloadResult> {
  const allowed = browserUrlAllowed(url);
  if (!allowed.ok) return { ok: false, detail: allowed.error! };
  const maxBytes = opts.maxBytes ?? 50 * 1024 * 1024;
  const res = await (opts.fetchImpl ?? fetch)(url, { redirect: "follow" });
  if (!res.ok) return { ok: false, detail: `download failed: HTTP ${res.status}` };
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return { ok: false, detail: `file too large: ${declared} bytes > cap ${maxBytes}` };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) return { ok: false, detail: `file too large: ${buf.length} bytes > cap ${maxBytes}` };
  const rawName = opts.filename || basename(new URL(url).pathname) || "download.bin";
  const safeName = rawName.replace(/[^\w.\- ]/g, "_").slice(0, 120) || "download.bin";
  await mkdir(dir, { recursive: true });
  const path = join(dir, safeName);
  await writeFile(path, buf);
  return { ok: true, path, bytes: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex").slice(0, 16),
    detail: `downloaded ${buf.length} bytes to ${path}` };
}

export type WorkflowBlock =
  | { type: "navigate"; url: string }
  | { type: "act"; prompt: string; selector?: string }
  | { type: "extract"; prompt: string; schema?: ExtractSchema; saveAs?: string }
  | { type: "validate"; prompt: string }
  | { type: "form"; data: Record<string, string>; submit?: boolean }
  | { type: "download"; url: string }
  | { type: "for-each"; items: string[]; blocks: WorkflowBlock[] }
  | { type: "condition"; prompt: string; thenBlocks: WorkflowBlock[]; else?: WorkflowBlock[] };

export interface Workflow { id: string; name: string; blocks: WorkflowBlock[]; createdAtMs: number }
export interface RunEvent { atMs: number; runId: string; block: string; status: string; detail: string }
export interface WorkflowRun {
  id: string; workflowId: string; status: "running" | "done" | "failed" | "paused";
  startedAtMs: number; finishedAtMs?: number;
  results: { block: string; ok: boolean; detail: string }[];
  outputs: Record<string, unknown>;
}

/** Reusable workflows + livestream status over one AiPage. */
export class SkyvernManager {
  private readonly page: AiPage;
  private readonly downloadDir: string;
  private readonly now: () => number;
  private workflows = new Map<string, Workflow>();
  private runs: WorkflowRun[] = [];
  private events: RunEvent[] = [];
  private listeners = new Set<(e: RunEvent) => void>();
  private active: { runId: string; block: string } | null = null;

  constructor(driver: PageDriver, opts: { downloadDir: string; now?: () => number }) {
    this.page = new AiPage(driver);
    this.downloadDir = opts.downloadDir;
    this.now = opts.now ?? Date.now;
  }
  get aiPage(): AiPage { return this.page; }

  createWorkflow(name: string, blocks: WorkflowBlock[]): Workflow {
    const wf: Workflow = { id: randomUUID().slice(0, 8), name, blocks, createdAtMs: this.now() };
    this.workflows.set(wf.id, wf);
    return wf;
  }
  listWorkflows(): Workflow[] { return [...this.workflows.values()]; }
  listRuns(): WorkflowRun[] { return this.runs.slice(-20); }

  /** Livestream: subscribe to run events; status() is the pollable frame. */
  subscribe(fn: (e: RunEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(runId: string, block: string, status: string, detail: string): void {
    const e: RunEvent = { atMs: this.now(), runId, block, status, detail: redactSecrets(detail).slice(0, 240) };
    this.events = [...this.events.slice(-199), e];
    for (const fn of this.listeners) fn(e);
  }
  status(): {
    modelHookRegistered: boolean; workflows: number; runs: number;
    active: { runId: string; block: string } | null; events: RunEvent[];
  } {
    return { modelHookRegistered: skyvernModelRegistered(), workflows: this.workflows.size,
      runs: this.runs.length, active: this.active, events: this.events.slice(-30) };
  }

  async runWorkflow(idOrBlocks: string | WorkflowBlock[], name = "adhoc"): Promise<WorkflowRun> {
    const wf = typeof idOrBlocks === "string" ? this.workflows.get(idOrBlocks) : undefined;
    const blocks = wf ? wf.blocks : (idOrBlocks as WorkflowBlock[]);
    const run: WorkflowRun = { id: randomUUID().slice(0, 8), workflowId: wf?.id ?? name,
      status: "running", startedAtMs: this.now(), results: [], outputs: {} };
    this.runs.push(run);
    const ok = await this.runBlocks(blocks, run, "");
    run.status = ok ? "done" : run.status === "paused" ? "paused" : "failed";
    run.finishedAtMs = this.now();
    this.active = null;
    this.emit(run.id, "workflow", run.status, `${run.results.filter((r) => r.ok).length}/${run.results.length} blocks ok`);
    return run;
  }

  private async runBlocks(blocks: WorkflowBlock[], run: WorkflowRun, prefix: string): Promise<boolean> {
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i]!;
      const label = `${prefix}${i}:${block.type}`;
      this.active = { runId: run.id, block: label };
      this.emit(run.id, label, "running", block.type);
      const record = (ok: boolean, detail: string): boolean => {
        run.results.push({ block: label, ok, detail });
        this.emit(run.id, label, ok ? "done" : "failed", detail);
        return ok;
      };
      try {
        switch (block.type) {
          case "navigate": {
            const r = await this.page.act(`open ${block.url}`);
            if (!record(r.ok, r.detail)) return false;
            break;
          }
          case "act": {
            const r = await this.page.act(block.prompt, { selector: block.selector });
            const paused = r.steps.some((s) => s.status === "needs-confirm" || s.status === "human-only" || s.status === "captcha");
            if (paused) run.status = "paused";
            if (!record(r.ok, r.detail)) return false;
            break;
          }
          case "extract": {
            const r = await this.page.extract(block.prompt, block.schema ?? {});
            if (block.saveAs) run.outputs[block.saveAs] = r.data;
            if (!record(r.ok, r.detail)) return false;
            break;
          }
          case "validate": {
            const r = await this.page.validate(block.prompt);
            if (!record(r.valid, r.evidence)) return false;
            break;
          }
          case "form": {
            const r = await this.page.fillForm(block.data, { submit: block.submit });
            if (!record(r.ok, r.detail)) return false;
            break;
          }
          case "download": {
            const r = await downloadFile(block.url, this.downloadDir);
            run.outputs[`download:${label}`] = r;
            if (!record(r.ok, r.detail)) return false;
            break;
          }
          case "for-each": {
            for (const item of block.items) {
              const inner = block.blocks.map((b) => JSON.parse(
                JSON.stringify(b).replaceAll("{{item}}", item)) as WorkflowBlock);
              if (!await this.runBlocks(inner, run, `${label}[${item}].`)) return false;
            }
            record(true, `looped ${block.items.length} item(s)`);
            break;
          }
          case "condition": {
            const r = await this.page.validate(block.prompt);
            const branch = r.valid ? block.thenBlocks : block.else ?? [];
            record(true, `condition ${r.valid ? "true" : "false"}: ${r.evidence}`);
            if (!await this.runBlocks(branch, run, `${label}.`)) return false;
            break;
          }
        }
      } catch (error) {
        record(false, error instanceof Error ? error.message : String(error));
        return false;
      }
    }
    return true;
  }
}
