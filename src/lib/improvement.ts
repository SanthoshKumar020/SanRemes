import { useEffect, useSyncExternalStore } from "react";
import { api, ApiError } from "@/state/api";

/** Bounded self-improvement: local friction metrics, a playbook of approved
 * notes, and reviewable proposals. Nothing here changes the app on its own —
 * a proposal only takes effect after a person approves it, and the applied
 * UI config is allowlisted plain data (order, visibility, density, copy),
 * never markup or code. */

export type ImprovementTier = 0 | 1 | 2;

export interface ImprovementSettings {
  tier: ImprovementTier;
  configUrl?: string;
}

export interface ImprovementSummary {
  counts: Record<string, number>;
  total: number;
}

export interface PlaybookBullet {
  id: string;
  scope: string;
  text: string;
  helpful: number;
  harmful: number;
  approved: boolean;
  source: string;
}

export interface ImprovementProposal {
  id: string;
  title: string;
  detail: string;
  kind: string;
  status: string;
}

export const HOME_SECTIONS = [
  "attention", "flagship", "companies", "chat", "recommender", "actions",
  "what-happened", "your-day", "recent", "bots", "systems", "goals",
  "first-win", "guide", "guide-ready",
] as const;
export type HomeSectionId = (typeof HOME_SECTIONS)[number];

export const HOME_COPY_KEYS = [
  "home.heading", "home.tagline", "home.startCompanyCta", "home.newChat",
] as const;
export type HomeCopyKey = (typeof HOME_COPY_KEYS)[number];

export type HomeDensity = "compact" | "comfortable" | "spacious";

export interface ImprovementUiConfig {
  homeOrder: HomeSectionId[];
  hidden: HomeSectionId[];
  density: HomeDensity;
  copy: Partial<Record<HomeCopyKey, string>>;
}

export interface ImprovementConfig {
  version: string | null;
  ui: ImprovementUiConfig;
}

export const DEFAULT_UI_CONFIG: ImprovementUiConfig = {
  homeOrder: [],
  hidden: [],
  density: "comfortable",
  copy: {},
};

export class ImprovementUnavailable extends Error {
  constructor() {
    super("Self-improvement is not available on this server yet.");
    this.name = "ImprovementUnavailable";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const asString = (value: unknown): string => (typeof value === "string" ? value : "");
const asNumber = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

function unwrap(answer: unknown, ...keys: string[]): unknown {
  if (!isRecord(answer)) return answer;
  for (const key of keys) if (key in answer) return answer[key];
  return answer;
}

async function request<T>(path: string, init?: RequestInit & { background?: boolean }): Promise<T> {
  try {
    return await api<T>(path, init);
  } catch (cause) {
    if (cause instanceof ApiError && (cause.status === 404 || cause.status === 501)) {
      throw new ImprovementUnavailable();
    }
    throw cause;
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

export function normalizeSettings(answer: unknown): ImprovementSettings {
  const raw = unwrap(answer, "settings");
  const record = isRecord(raw) ? raw : {};
  const tier = record.tier === 1 || record.tier === 2 ? record.tier : 0;
  const configUrl = asString(record.configUrl).trim();
  return configUrl ? { tier, configUrl } : { tier };
}

export async function loadImprovementSettings(): Promise<ImprovementSettings> {
  const settings = normalizeSettings(await request("/api/improvement/settings"));
  cacheTier(settings.tier);
  return settings;
}

export async function saveImprovementSettings(settings: ImprovementSettings): Promise<ImprovementSettings> {
  const saved = normalizeSettings(await request("/api/improvement/settings", json("PUT", settings)));
  cacheTier(saved.tier);
  return saved;
}

export function normalizeSummary(answer: unknown): ImprovementSummary {
  const raw = unwrap(answer, "summary");
  const record = isRecord(raw) ? raw : {};
  const source = isRecord(record.counts) ? record.counts
    : isRecord(record.byEvent) ? record.byEvent
    : isRecord(record.events) ? record.events
    : {};
  const counts: Record<string, number> = {};
  for (const [event, count] of Object.entries(source)) {
    if (/^[a-z0-9._-]{1,64}$/i.test(event)) counts[event] = asNumber(count);
  }
  const total = asNumber(record.total) || Object.values(counts).reduce((sum, count) => sum + count, 0);
  return { counts, total };
}

export async function loadImprovementSummary(): Promise<ImprovementSummary> {
  return normalizeSummary(await request("/api/improvement/events/summary"));
}

export function normalizeBullet(raw: unknown): PlaybookBullet | null {
  if (!isRecord(raw) || !asString(raw.id)) return null;
  return {
    id: asString(raw.id),
    scope: asString(raw.scope) || "general",
    text: asString(raw.text),
    helpful: asNumber(raw.helpful),
    harmful: asNumber(raw.harmful),
    approved: raw.approved === true,
    source: asString(raw.source) || "manual",
  };
}

function normalizeList<T>(answer: unknown, keys: string[], item: (raw: unknown) => T | null): T[] {
  const raw = unwrap(answer, ...keys);
  if (!Array.isArray(raw)) return [];
  return raw.map(item).filter((entry): entry is T => entry !== null);
}

export async function loadPlaybook(): Promise<PlaybookBullet[]> {
  return normalizeList(await request("/api/improvement/playbook"), ["bullets", "playbook", "items"], normalizeBullet);
}

export async function addPlaybookBullet(scope: string, text: string): Promise<PlaybookBullet | null> {
  const answer = await request("/api/improvement/playbook", json("POST", { scope, text }));
  return normalizeBullet(unwrap(answer, "bullet", "item"));
}

export async function updatePlaybookBullet(id: string, patch: Partial<Pick<PlaybookBullet, "scope" | "text" | "approved">>): Promise<PlaybookBullet | null> {
  const answer = await request(`/api/improvement/playbook/${encodeURIComponent(id)}`, json("PATCH", patch));
  return normalizeBullet(unwrap(answer, "bullet", "item"));
}

export async function deletePlaybookBullet(id: string): Promise<void> {
  await request(`/api/improvement/playbook/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function normalizeProposal(raw: unknown): ImprovementProposal | null {
  if (!isRecord(raw) || !asString(raw.id)) return null;
  const title = asString(raw.title) || asString(raw.summary) || asString(raw.text) || asString(raw.kind) || "Proposal";
  const detail = [asString(raw.detail), asString(raw.rationale), asString(raw.description)]
    .find((part) => part && part !== title) ?? "";
  return {
    id: asString(raw.id),
    title,
    detail,
    kind: asString(raw.kind),
    status: asString(raw.status) || "pending",
  };
}

export async function loadProposals(): Promise<ImprovementProposal[]> {
  return normalizeList(await request("/api/improvement/proposals"), ["proposals", "items"], normalizeProposal);
}

export async function reflectNow(): Promise<ImprovementProposal[]> {
  const answer = await request("/api/improvement/reflect", json("POST", {}));
  const proposals = normalizeList(answer, ["proposals", "items"], normalizeProposal);
  return proposals.length ? proposals : loadProposals();
}

export async function decideProposal(id: string, decision: "approve" | "reject"): Promise<void> {
  await request(`/api/improvement/proposals/${encodeURIComponent(id)}/${decision}`, json("POST", {}));
  if (decision === "approve") void loadImprovementConfig(true).catch(() => {});
}

const UNSAFE_COPY = /[<>`\\]|\bjavascript\s*:|\bdata\s*:|\bon\w+\s*=|https?:\/\/|\{\{|\$\{/i;

export function sanitizeCopy(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || text.length > 80 || UNSAFE_COPY.test(text)) return null;
  if ([...text].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null;
  return text;
}

function sanitizeSections(value: unknown): HomeSectionId[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<HomeSectionId>();
  for (const entry of value) {
    if (typeof entry === "string" && (HOME_SECTIONS as readonly string[]).includes(entry)) {
      seen.add(entry as HomeSectionId);
    }
  }
  return [...seen];
}

export function sanitizeUiConfig(raw: unknown): ImprovementUiConfig {
  if (!isRecord(raw)) return { ...DEFAULT_UI_CONFIG, copy: {} };
  const density: HomeDensity = raw.density === "compact" || raw.density === "spacious"
    ? raw.density
    : "comfortable";
  const copy: Partial<Record<HomeCopyKey, string>> = {};
  if (isRecord(raw.copy)) {
    for (const key of HOME_COPY_KEYS) {
      const text = sanitizeCopy(raw.copy[key]);
      if (text) copy[key] = text;
    }
  }
  return {
    homeOrder: sanitizeSections(raw.homeOrder),
    hidden: sanitizeSections(raw.hidden),
    density,
    copy,
  };
}

export function normalizeConfig(answer: unknown): ImprovementConfig {
  const record = isRecord(answer) ? answer : {};
  const bundle = record.bundle;
  const version = isRecord(bundle)
    ? asString(bundle.version) || asString(bundle.id) || null
    : typeof bundle === "string" || typeof bundle === "number"
      ? String(bundle)
      : asString(record.version) || null;
  return { version, ui: sanitizeUiConfig(record.ui) };
}

let configCache: ImprovementConfig = { version: null, ui: DEFAULT_UI_CONFIG };
let configLoaded = false;
let configInflight: Promise<ImprovementConfig> | null = null;
const configListeners = new Set<() => void>();

function publishConfig(config: ImprovementConfig): void {
  configCache = config;
  configLoaded = true;
  for (const listener of configListeners) listener();
}

export async function loadImprovementConfig(force = false): Promise<ImprovementConfig> {
  if (configLoaded && !force) return configCache;
  if (configInflight && !force) return configInflight;
  configInflight = request("/api/improvement/config", { background: true })
    .then((answer) => {
      const config = normalizeConfig(answer);
      publishConfig(config);
      return config;
    })
    .finally(() => { configInflight = null; });
  return configInflight;
}

export async function rollbackImprovementConfig(): Promise<ImprovementConfig> {
  const answer = await request("/api/improvement/config/rollback", json("POST", {}));
  const config = isRecord(answer) && ("ui" in answer || "bundle" in answer)
    ? normalizeConfig(answer)
    : await loadImprovementConfig(true);
  publishConfig(config);
  return config;
}

export function useImprovementUiConfig(): ImprovementUiConfig {
  const config = useSyncExternalStore(
    (listener) => {
      configListeners.add(listener);
      return () => { configListeners.delete(listener); };
    },
    () => configCache,
    () => configCache,
  );
  useEffect(() => { void loadImprovementConfig().catch(() => {}); }, []);
  return config.ui;
}

/** Flex order per Home section: listed sections first in the given order,
 * the rest keep their natural place after them. */
export function homeSectionOrders(ui: ImprovementUiConfig): Map<HomeSectionId, number> {
  const orders = new Map<HomeSectionId, number>();
  ui.homeOrder.forEach((id, index) => orders.set(id, index));
  HOME_SECTIONS.forEach((id, index) => {
    if (!orders.has(id)) orders.set(id, ui.homeOrder.length + index);
  });
  return orders;
}

export function applyHomeUiConfig(root: ParentNode, ui: ImprovementUiConfig): void {
  const orders = homeSectionOrders(ui);
  const hidden = new Set(ui.hidden);
  for (const section of root.querySelectorAll<HTMLElement>("[data-home-section]")) {
    const id = section.dataset.homeSection as HomeSectionId | undefined;
    if (!id || !orders.has(id)) continue;
    section.style.order = String(orders.get(id));
    const hide = hidden.has(id);
    section.hidden = hide;
    section.style.display = hide ? "none" : "";
  }
}

let cachedTier: ImprovementTier = 0;
let tierKnown = false;

function cacheTier(tier: ImprovementTier): void {
  cachedTier = tier;
  tierKnown = true;
}

export function improvementTier(): ImprovementTier {
  return tierKnown ? cachedTier : 0;
}

/** Test seam and settings-screen sync: the tier the tracker gates on. */
export function setCachedTier(tier: ImprovementTier): void {
  cacheTier(tier);
}

export type ImprovementMetric = number | boolean | string;
export type ImprovementMetrics = Record<string, ImprovementMetric>;

const SAFE_TOKEN = /^[a-z0-9._-]{1,64}$/i;

/** Metrics only: numbers, booleans and short enum-like tokens. Anything that
 * could carry user content (free text, long strings) is dropped here, before
 * it can leave the device, whatever the caller passed. */
export function sanitizeMetrics(metrics: ImprovementMetrics): ImprovementMetrics {
  const clean: ImprovementMetrics = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (!SAFE_TOKEN.test(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
    else if (typeof value === "boolean") clean[key] = value;
    else if (typeof value === "string" && SAFE_TOKEN.test(value)) clean[key] = value;
  }
  return clean;
}

const lastSentAt = new Map<string, number>();
const SEND_THROTTLE_MS = 1_000;

export function shouldSendEvent(event: string, tier: ImprovementTier, now: number): boolean {
  if (tier < 1 || !SAFE_TOKEN.test(event)) return false;
  return now - (lastSentAt.get(event) ?? -Infinity) >= SEND_THROTTLE_MS;
}

export function sendImprovementEvent(event: string, metrics: ImprovementMetrics = {}): boolean {
  const now = Date.now();
  if (!shouldSendEvent(event, improvementTier(), now)) return false;
  lastSentAt.set(event, now);
  void request("/api/improvement/events", {
    ...json("POST", { event, ...sanitizeMetrics(metrics) }),
    background: true,
  }).catch(() => {});
  return true;
}

export interface ClickStamp {
  target: string;
  at: number;
}

/** Three or more clicks on the same target inside a second. Pure, so the
 * rule is testable without a DOM. */
export function isRageClick(history: readonly ClickStamp[], next: ClickStamp, windowMs = 1_000, threshold = 3): boolean {
  const recent = history.filter((click) => click.target === next.target && next.at - click.at < windowMs);
  return recent.length + 1 >= threshold;
}

export interface FlowTracker {
  start: (flow: string) => void;
  complete: (flow: string) => void;
  abandon: (flow: string, step?: string) => void;
}

export function createFlowTracker(
  send: (event: string, metrics: ImprovementMetrics) => void = sendImprovementEvent,
  now: () => number = Date.now,
): FlowTracker {
  const started = new Map<string, number>();
  return {
    start(flow) {
      if (SAFE_TOKEN.test(flow)) started.set(flow, now());
    },
    complete(flow) {
      started.delete(flow);
    },
    abandon(flow, step) {
      const at = started.get(flow);
      if (at === undefined) return;
      started.delete(flow);
      send("flow_abandon", {
        flow,
        ...(step && SAFE_TOKEN.test(step) ? { step } : {}),
        durationMs: Math.max(0, now() - at),
      });
    },
  };
}

export const flowTracker = createFlowTracker();

/** A target name built only from app-owned markers — never text, ids or
 * values, which can carry what a person typed or named. */
export function clickTargetKey(element: Element | null): string {
  if (!element) return "unknown";
  const section = element.closest("[data-home-section]")?.getAttribute("data-home-section");
  const block = element.closest("[data-settings-block]")?.getAttribute("data-settings-block");
  const role = element.getAttribute("role");
  const parts = [element.tagName.toLowerCase(), section, block, role]
    .filter((part): part is string => Boolean(part) && SAFE_TOKEN.test(part as string));
  return parts.join(".") || "unknown";
}

const DEAD_CLICK_EXEMPT = "input, textarea, select, a[href], [contenteditable]";

/** Watches for rage clicks and clicks that change nothing. Sends metrics
 * only, and only when the saved tier allows it; tier 0 (the default, and
 * the state until settings load) sends nothing. Returns its cleanup. */
export function installFrictionTracker(): () => void {
  if (typeof document === "undefined") return () => {};
  void loadImprovementSettings().catch(() => {});
  let history: ClickStamp[] = [];
  let lastDeadCheckAt = 0;
  let observer: MutationObserver | null = null;
  let deadTimer: number | undefined;

  const onClick = (event: MouseEvent) => {
    if (improvementTier() < 1) return;
    const target = event.target instanceof Element ? event.target : null;
    const key = clickTargetKey(target);
    const stamp = { target: key, at: Date.now() };
    if (isRageClick(history, stamp)) {
      sendImprovementEvent("rage_click", { target: key });
      history = [];
    } else {
      history = [...history.filter((click) => stamp.at - click.at < 1_000), stamp].slice(-12);
    }
    if (!target || target.closest(DEAD_CLICK_EXEMPT) || stamp.at - lastDeadCheckAt < 500) return;
    lastDeadCheckAt = stamp.at;
    let mutated = false;
    observer?.disconnect();
    observer = new MutationObserver(() => { mutated = true; });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    window.clearTimeout(deadTimer);
    deadTimer = window.setTimeout(() => {
      observer?.disconnect();
      observer = null;
      if (!mutated) sendImprovementEvent("dead_click", { target: key });
    }, 400);
  };

  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    observer?.disconnect();
    window.clearTimeout(deadTimer);
  };
}
