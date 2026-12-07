/** Client for the SanRemes Bot API: the same public hooks route the Telegram and
 * WhatsApp bridges use. The key is never logged; errors carry a machine-readable
 * code so the caller can explain the fix instead of printing the key. */

export interface BotApiConfig {
  baseUrl: string;
  botId: string;
  key: string;
}

export type BotApiResult =
  | { kind: "reply"; reply: string; thread: string }
  | { kind: "working"; thread: string }
  | { kind: "needs_approval"; thread: string };

export type BotApiErrorCode =
  | "unreachable"
  | "invalid_key"
  | "api_off"
  | "no_such_bot"
  | "no_such_thread"
  | "busy"
  | "rate_limited"
  | "could_not_answer"
  | "bad_request"
  | "needs_newer_server"
  | "http_error";

export class BotApiError extends Error {
  readonly code: BotApiErrorCode;
  readonly httpStatus?: number;
  constructor(code: BotApiErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = "BotApiError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/** Mirrors the server's BOT_API_MAX_MESSAGE_CHARS (server/bot-api.ts). */
export const MAX_MESSAGE_CHARS = 20_000;
/** Seconds the POST waits for a reply before the server answers "working". */
export const DEFAULT_WAIT_SECONDS = 45;
/** How often a "working" thread is polled for its reply. */
export const POLL_INTERVAL_MS = 2_000;
/** How long polling continues before reporting the turn as still working. */
export const POLL_TIMEOUT_MS = 5 * 60_000;

export function messagesEndpoint(config: BotApiConfig): string {
  const base = config.baseUrl.replace(/\/+$/, "");
  return `${base}/hooks/api/bots/${encodeURIComponent(config.botId)}/messages`;
}

type RawReply = {
  reply?: unknown;
  thread?: unknown;
  status?: unknown;
  error?: unknown;
};

function parseReply(body: unknown): BotApiResult {
  const raw = (body ?? {}) as RawReply;
  const thread = typeof raw.thread === "string" ? raw.thread : "";
  if (typeof raw.reply === "string") return { kind: "reply", reply: raw.reply, thread };
  if (raw.status === "needs_approval") return { kind: "needs_approval", thread };
  return { kind: "working", thread };
}

function httpError(status: number, body: unknown): BotApiError {
  const raw = (body ?? {}) as RawReply;
  const detail = typeof raw.error === "string" && raw.error ? raw.error : `The Bot API answered ${status}.`;
  switch (status) {
    case 401:
      return new BotApiError("invalid_key", "The Bot API key was rejected. Set the key from the bot's Bot API card again.", 401);
    case 403:
      return new BotApiError("api_off", detail, 403);
    case 404:
      return new BotApiError("no_such_bot", "No bot with that ID, or the Bot API is off for it.", 404);
    case 409:
      return new BotApiError("busy", "The bot is busy. Wait a moment and send again.", 409);
    case 429:
      return new BotApiError("rate_limited", "Too many calls: this key takes 10 a minute. Wait a minute and send again.", 429);
    case 502:
      return new BotApiError("could_not_answer", detail, 502);
    default:
      return new BotApiError(status >= 400 && status < 500 ? "bad_request" : "http_error", detail, status);
  }
}

async function requestJson(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new BotApiError("unreachable", "The Bot API did not answer in time. Check that SanRemes is running.");
    }
    throw new BotApiError("unreachable", "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
  }
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

/**
 * Whether the local server answers at all. A GET with no thread is not a real
 * call: the server answers 404 "no such thread" once the key and the Bot API
 * are good, which still proves it is up.
 */
export async function probe(config: BotApiConfig): Promise<
  | { reachable: true; auth: "ok" | "invalid_key" | "api_off"; httpStatus: number }
  | { reachable: false }
> {
  let response: Response;
  try {
    response = await fetch(messagesEndpoint(config), {
      method: "GET",
      headers: { Authorization: `Bearer ${config.key}` },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    return { reachable: false };
  }
  if (response.status === 401) return { reachable: true, auth: "invalid_key", httpStatus: 401 };
  if (response.status === 403) return { reachable: true, auth: "api_off", httpStatus: 403 };
  return { reachable: true, auth: "ok", httpStatus: response.status };
}

export async function sendMessage(
  config: BotApiConfig,
  message: string,
  opts: { thread?: string; waitSeconds?: number } = {},
): Promise<BotApiResult> {
  const body: Record<string, unknown> = { message, wait: opts.waitSeconds ?? DEFAULT_WAIT_SECONDS };
  if (opts.thread) body.thread = opts.thread;
  const { status, body: raw } = await requestJson(
    messagesEndpoint(config),
    {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    (opts.waitSeconds ?? DEFAULT_WAIT_SECONDS) * 1000 + 15_000,
  );
  if (status === 200 || status === 202) return parseReply(raw);
  throw httpError(status, raw);
}

/** One status read of a thread the API opened. */
export async function pollThread(config: BotApiConfig, thread: string): Promise<BotApiResult> {
  const url = `${messagesEndpoint(config)}?thread=${encodeURIComponent(thread)}`;
  const { status, body: raw } = await requestJson(
    url,
    { method: "GET", headers: { Authorization: `Bearer ${config.key}` } },
    10_000,
  );
  if (status === 200 || status === 202) return parseReply(raw);
  if (status === 404) throw new BotApiError("no_such_thread", "That conversation is gone. Start a new chat.", 404);
  throw httpError(status, raw);
}

/**
 * Follows a "working" thread until it answers, asks for approval, or the
 * timeout passes. Polls are GETs, so they do not spend the key's 10-a-minute
 * call allowance.
 */
export async function waitForReply(
  config: BotApiConfig,
  thread: string,
  opts: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<BotApiResult | { kind: "still_working"; thread: string }> {
  const interval = opts.pollIntervalMs ?? POLL_INTERVAL_MS;
  const deadline = Date.now() + (opts.timeoutMs ?? POLL_TIMEOUT_MS);
  for (;;) {
    if (opts.signal?.aborted) return { kind: "still_working", thread };
    const result = await pollThread(config, thread);
    if (result.kind !== "working") return result;
    if (Date.now() >= deadline) return { kind: "still_working", thread };
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

// ---------------------------------------------------------------------------
// Desktop Hub routes (v0.4.0): the twelve surfaces in the Hub view. These
// routes only exist on a newer desktop server than v0.1.12, so a 404 or 502
// from one of them means "needs a newer desktop server", never a crash and
// never a missing bot. The message routes above keep their own mapping.
// ---------------------------------------------------------------------------

export const NEEDS_NEWER_SERVER_MESSAGE =
  "This needs a newer SanRemes desktop app — the desktop server on this machine does not have that feature yet.";

export function isNeedsNewerServer(error: unknown): boolean {
  return error instanceof BotApiError && error.code === "needs_newer_server";
}

function desktopUrl(config: BotApiConfig, path: string): string {
  return `${config.baseUrl.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

function desktopHttpError(status: number, body: unknown): BotApiError {
  const raw = (body ?? {}) as RawReply;
  const detail = typeof raw.error === "string" && raw.error ? raw.error : `The desktop server answered ${status}.`;
  if (status === 404 || status === 501 || status === 502) {
    return new BotApiError("needs_newer_server", NEEDS_NEWER_SERVER_MESSAGE, status);
  }
  switch (status) {
    case 401:
      return new BotApiError("invalid_key", "The Bot API key was rejected. Set the key from the bot's Bot API card again.", 401);
    case 403:
      return new BotApiError("api_off", detail, 403);
    case 409:
      return new BotApiError("busy", "The bot is busy. Wait a moment and try again.", 409);
    case 429:
      return new BotApiError("rate_limited", "Too many calls: this key takes 10 a minute. Wait a minute and try again.", 429);
    default:
      return new BotApiError(status >= 400 && status < 500 ? "bad_request" : "http_error", detail, status);
  }
}

async function desktopRequest(
  config: BotApiConfig,
  path: string,
  init: RequestInit,
  timeoutMs = 30_000,
): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetch(desktopUrl(config, path), {
      ...init,
      headers: { Authorization: `Bearer ${config.key}`, ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new BotApiError("unreachable", "The desktop server did not answer in time. Check that SanRemes is running.");
    }
    throw new BotApiError("unreachable", "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
  }
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

async function desktopJson<T>(config: BotApiConfig, path: string, init: RequestInit, timeoutMs?: number): Promise<T> {
  const { status, body } = await desktopRequest(config, path, init, timeoutMs);
  if (status >= 200 && status < 300) return body as T;
  throw desktopHttpError(status, body);
}

function jsonInit(method: string, payload?: unknown): RequestInit {
  return payload === undefined
    ? { method }
    : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

async function desktopGet<T>(config: BotApiConfig, path: string, timeoutMs?: number): Promise<T> {
  return desktopJson<T>(config, path, { method: "GET" }, timeoutMs);
}

async function desktopPost<T>(config: BotApiConfig, path: string, payload?: unknown, timeoutMs?: number): Promise<T> {
  return desktopJson<T>(config, path, jsonInit("POST", payload), timeoutMs);
}

async function desktopPatch<T>(config: BotApiConfig, path: string, payload?: unknown): Promise<T> {
  return desktopJson<T>(config, path, jsonInit("PATCH", payload));
}

async function desktopDelete<T>(config: BotApiConfig, path: string): Promise<T> {
  return desktopJson<T>(config, path, { method: "DELETE" });
}

function botPath(config: BotApiConfig, suffix: string): string {
  return `/hooks/api/bots/${encodeURIComponent(config.botId)}${suffix}`;
}

// 1. Approvals

export interface ApprovalOption {
  id?: string;
  label?: string;
  value?: string;
}

export interface Approval {
  threadId: string;
  requestId: string;
  botId: string;
  botName?: string;
  title: string;
  subtitle?: string;
  tool?: string;
  requestType?: string;
  options?: ApprovalOption[];
}

export async function listApprovals(config: BotApiConfig): Promise<Approval[]> {
  const body = await desktopGet<{ approvals?: unknown }>(config, botPath(config, "/approvals"));
  return Array.isArray(body.approvals) ? (body.approvals as Approval[]) : [];
}

export async function answerApproval(
  config: BotApiConfig,
  requestId: string,
  answer: { behavior: "allow" | "deny" | "answer"; message?: string; always?: boolean },
): Promise<{ ok?: boolean; outcome?: string }> {
  return desktopPost(config, botPath(config, `/approvals/${encodeURIComponent(requestId)}`), answer);
}

export interface CompanySummary {
  id: string;
  name: string;
  packId: string;
  status: string;
  workspaceRoot: string | null;
}

export interface CompanyWorkspaceProposal {
  proposalId: string;
  requestId: string;
  threadId: string;
  status: string;
  files: Array<{ path: string }>;
  createdAt: number;
}

export interface CompanyWorkspaceSummary {
  company: CompanySummary;
  proposals: CompanyWorkspaceProposal[];
  gitStatus: { isRepo: boolean; branch?: string; dirty?: boolean; changed?: number; ahead?: number; behind?: number } | null;
  activity: Array<{ id: string; at: number; actor: string; action: string; detail: string }>;
}

function asCompany(value: unknown): CompanySummary | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.id !== "string" || typeof entry.name !== "string" || typeof entry.packId !== "string") return null;
  return {
    id: entry.id,
    name: entry.name,
    packId: entry.packId,
    status: typeof entry.status === "string" ? entry.status : "",
    workspaceRoot: typeof entry.workspaceRoot === "string" ? entry.workspaceRoot : null,
  };
}

function asProposal(value: unknown): CompanyWorkspaceProposal | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.proposalId !== "string" || typeof entry.requestId !== "string" || typeof entry.threadId !== "string") return null;
  return {
    proposalId: entry.proposalId,
    requestId: entry.requestId,
    threadId: entry.threadId,
    status: typeof entry.status === "string" ? entry.status : "",
    files: Array.isArray(entry.files)
      ? entry.files.filter((file): file is { path: string } => Boolean(file) && typeof file === "object" && typeof (file as { path?: unknown }).path === "string")
      : [],
    createdAt: typeof entry.createdAt === "number" ? entry.createdAt : 0,
  };
}

export async function listCompanies(config: BotApiConfig): Promise<CompanySummary[]> {
  const body = await desktopGet<{ companies?: unknown }>(config, botPath(config, "/companies"));
  if (!Array.isArray(body.companies)) return [];
  return body.companies.map(asCompany).filter((entry): entry is CompanySummary => entry !== null);
}

export async function workspaceSummary(config: BotApiConfig, companyId: string): Promise<CompanyWorkspaceSummary | null> {
  const body = await desktopGet<{ company?: unknown; proposals?: unknown; gitStatus?: unknown; activity?: unknown }>(
    config, botPath(config, `/companies/${encodeURIComponent(companyId)}/workspace`),
  );
  const company = asCompany(body.company);
  if (!company) return null;
  const gitStatus = body.gitStatus !== null && typeof body.gitStatus === "object"
    ? body.gitStatus as CompanyWorkspaceSummary["gitStatus"]
    : null;
  return {
    company,
    proposals: Array.isArray(body.proposals) ? body.proposals.map(asProposal).filter((entry): entry is CompanyWorkspaceProposal => entry !== null) : [],
    gitStatus,
    activity: Array.isArray(body.activity)
      ? body.activity.filter((event): event is CompanyWorkspaceSummary["activity"][number] =>
        Boolean(event) && typeof event === "object" && typeof (event as { actor?: unknown }).actor === "string")
      : [],
  };
}

// 2. Systems and bot presets

export interface DesktopSystem {
  id: string;
  name: string;
  description?: string;
  objective?: string;
  [key: string]: unknown;
}

export interface BotPreset {
  id: string;
  name: string;
  description?: string;
  [key: string]: unknown;
}

export async function listSystems(config: BotApiConfig): Promise<DesktopSystem[]> {
  const body = await desktopGet<{ systems?: unknown }>(config, "/hooks/api/systems");
  return Array.isArray(body.systems) ? (body.systems as DesktopSystem[]) : [];
}

export async function listBotPresets(config: BotApiConfig): Promise<BotPreset[]> {
  const body = await desktopGet<{ presets?: unknown }>(config, "/hooks/api/bot-presets");
  return Array.isArray(body.presets) ? (body.presets as BotPreset[]) : [];
}

export async function attachSystem(config: BotApiConfig, systemId: string): Promise<unknown> {
  return desktopPost(config, botPath(config, "/systems/attach"), { systemId });
}

// 3. Needs You

export interface NeedsYouItem {
  kind: string;
  id: string;
  at?: string;
  botId?: string;
  threadId?: string;
  text?: string;
}

export async function listNeedsYou(config: BotApiConfig): Promise<NeedsYouItem[]> {
  const body = await desktopGet<{ items?: unknown }>(config, botPath(config, "/needs-you"));
  return Array.isArray(body.items) ? (body.items as NeedsYouItem[]) : [];
}

// 4. Connected apps

export interface ConnectedService {
  connected: boolean;
  accounts?: unknown[];
}

export async function listConnectedApps(config: BotApiConfig): Promise<Record<string, ConnectedService>> {
  const body = await desktopGet<{ services?: unknown }>(config, "/hooks/api/connectors/connected");
  return (body.services ?? {}) as Record<string, ConnectedService>;
}

export async function listConnectorCatalog(config: BotApiConfig): Promise<{ cards?: unknown[]; [key: string]: unknown }> {
  return desktopGet(config, "/hooks/api/connectors/catalog");
}

export async function authorizeApp(config: BotApiConfig, slug: string): Promise<string | undefined> {
  const body = await desktopPost<{ url?: unknown }>(config, botPath(config, `/apps/${encodeURIComponent(slug)}/authorize`));
  return typeof body.url === "string" ? body.url : undefined;
}

// 5. Image generation

export interface ImageStatus {
  hardware?: string;
  engines?: unknown;
  selected?: string;
  models?: Array<{ id?: string; name?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface ImageGenerateResult {
  file: string;
  engine?: string;
  model?: string;
  ms?: number;
  width?: number;
  height?: number;
  steps?: number;
  seed?: number;
  downloadUrl?: string;
}

export interface ImageNeedsDownload {
  needsDownload: true;
  model?: string;
  downloadUrl?: string;
  error?: string;
}

export async function imageStatus(config: BotApiConfig): Promise<ImageStatus> {
  return desktopGet(config, botPath(config, "/images/status"));
}

export async function generateImage(
  config: BotApiConfig,
  input: { prompt: string; modelId?: string; engine?: string; width?: number; height?: number; steps?: number; seed?: number; cfgScale?: number; negativePrompt?: string; download?: boolean },
): Promise<ImageGenerateResult | ImageNeedsDownload> {
  const { status, body } = await desktopRequest(config, botPath(config, "/images/generate"), jsonInit("POST", input), 300_000);
  if (status === 200) return body as ImageGenerateResult;
  if (status === 409) {
    const raw = (body ?? {}) as { error?: unknown; model?: unknown; downloadUrl?: unknown };
    return {
      needsDownload: true,
      model: typeof raw.model === "string" ? raw.model : undefined,
      downloadUrl: typeof raw.downloadUrl === "string" ? raw.downloadUrl : undefined,
      error: typeof raw.error === "string" ? raw.error : undefined,
    };
  }
  throw desktopHttpError(status, body);
}

export function imageFileUrl(config: BotApiConfig, name: string): string {
  return desktopUrl(config, botPath(config, `/images/${encodeURIComponent(name)}`));
}

/** Downloads a generated file (image or video) with the owner key. The
 * caller saves the bytes; the key only ever travels in the header. */
export async function downloadDesktopFile(config: BotApiConfig, url: string): Promise<Uint8Array> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${config.key}` },
    signal: AbortSignal.timeout(300_000),
  }).catch(() => {
    throw new BotApiError("unreachable", "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
  });
  if (!response.ok) throw desktopHttpError(response.status, await response.json().catch(() => null));
  return new Uint8Array(await response.arrayBuffer());
}

// 6. Bot management

export interface DesktopBot {
  id: string;
  name?: string;
  model?: string;
  [key: string]: unknown;
}

export async function listBots(config: BotApiConfig): Promise<DesktopBot[]> {
  const body = await desktopGet<{ bots?: unknown }>(config, "/hooks/api/bots");
  return Array.isArray(body.bots) ? (body.bots as DesktopBot[]) : [];
}

export async function createBot(config: BotApiConfig, input: Record<string, unknown>): Promise<DesktopBot> {
  return desktopPost(config, "/hooks/api/bots", input);
}

export async function updateBot(config: BotApiConfig, botId: string, patch: Record<string, unknown>): Promise<DesktopBot> {
  return desktopPatch(config, `/hooks/api/bots/${encodeURIComponent(botId)}`, patch);
}

export async function updateBotModel(config: BotApiConfig, botId: string, model?: string): Promise<unknown> {
  return desktopPatch(config, `/hooks/api/bots/${encodeURIComponent(botId)}/model`, { model });
}

export async function deleteBot(config: BotApiConfig, botId: string): Promise<unknown> {
  return desktopDelete(config, `/hooks/api/bots/${encodeURIComponent(botId)}`);
}

export async function duplicateBot(config: BotApiConfig, botId: string): Promise<DesktopBot> {
  return desktopPost(config, `/hooks/api/bots/${encodeURIComponent(botId)}/duplicate`);
}

// 7. Memory, goals, artifacts

export async function getBotMemory(config: BotApiConfig): Promise<unknown> {
  return desktopGet(config, botPath(config, "/memory"));
}

export async function getBotMemoryFile(config: BotApiConfig): Promise<string> {
  const { status, body } = await desktopRequest(config, botPath(config, "/memory/file"), { method: "GET" });
  if (status >= 200 && status < 300) return typeof body === "string" ? body : JSON.stringify(body, null, 2);
  throw desktopHttpError(status, body);
}

export type GoalStatus = "active" | "done" | "paused";

export interface Goal {
  id: string;
  title: string;
  description?: string;
  status: GoalStatus;
  createdAt?: string;
  updatedAt?: string;
}

export async function listGoals(config: BotApiConfig): Promise<Goal[]> {
  const body = await desktopGet<{ goals?: unknown } | Goal[]>(config, botPath(config, "/goals"));
  if (Array.isArray(body)) return body as Goal[];
  return Array.isArray(body.goals) ? (body.goals as Goal[]) : [];
}

export async function createGoal(config: BotApiConfig, input: { title: string; description?: string }): Promise<Goal> {
  return desktopPost(config, botPath(config, "/goals"), input);
}

export async function updateGoal(config: BotApiConfig, goalId: string, patch: { title?: string; description?: string; status?: GoalStatus }): Promise<Goal> {
  return desktopPatch(config, botPath(config, `/goals/${encodeURIComponent(goalId)}`), patch);
}

export interface ArtifactEntry {
  name: string;
  url: string;
  mime?: string;
  bytes?: number;
  at?: string;
}

export async function listArtifacts(config: BotApiConfig): Promise<ArtifactEntry[]> {
  const body = await desktopGet<{ artifacts?: unknown }>(config, botPath(config, "/artifacts"));
  return Array.isArray(body.artifacts) ? (body.artifacts as ArtifactEntry[]) : [];
}

// 8. Cost / usage

export interface UsageSummary {
  [key: string]: unknown;
}

export async function getUsage(
  config: BotApiConfig,
  params: { from?: string; to?: string; groupBy?: string; splitBy?: string } = {},
): Promise<UsageSummary> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const suffix = query.size > 0 ? `?${query}` : "";
  return desktopGet(config, `/hooks/api/usage${suffix}`);
}

// 9. Vision

export async function askVision(
  config: BotApiConfig,
  input: { imageBase64: string; mime: string; prompt?: string },
): Promise<{ ok: boolean; text?: string; ms?: number; reason?: string }> {
  return desktopPost(config, botPath(config, "/vision"), input, 120_000);
}

export async function downloadVisionModel(config: BotApiConfig): Promise<{ ok?: boolean; already?: boolean }> {
  return desktopPost(config, botPath(config, "/vision/download"), {}, 300_000);
}

// 10. Video (motion)

export interface MotionStatus {
  paidEnabled?: boolean;
  provider?: string;
  ready?: boolean;
  reason?: string;
}

export async function motionStatus(config: BotApiConfig): Promise<MotionStatus> {
  return desktopGet(config, botPath(config, "/motion/status"));
}

export async function generateMotion(
  config: BotApiConfig,
  input: { prompt: string; provider?: string },
): Promise<{ file: string; provider?: string; downloadUrl?: string }> {
  return desktopPost(config, botPath(config, "/motion/generate"), input, 600_000);
}

// 11. Job Bot

export interface JobsState {
  profile?: unknown;
  jobs?: unknown[];
  queue?: unknown[];
  runs?: unknown[];
  settings?: unknown;
  appliedToday?: number;
  [key: string]: unknown;
}

export async function getJobsState(config: BotApiConfig): Promise<JobsState> {
  return desktopGet(config, "/hooks/api/jobs");
}

export async function getJobsTracker(config: BotApiConfig): Promise<unknown> {
  return desktopGet(config, "/hooks/api/jobs/tracker");
}

export async function listJobRuns(config: BotApiConfig): Promise<unknown[]> {
  const body = await desktopGet<{ runs?: unknown } | unknown[]>(config, "/hooks/api/jobs/runs");
  if (Array.isArray(body)) return body;
  return Array.isArray(body.runs) ? body.runs : [];
}

export async function getJobRun(config: BotApiConfig, runId: string): Promise<unknown> {
  return desktopGet(config, `/hooks/api/jobs/runs/${encodeURIComponent(runId)}`);
}

export async function pauseJobRun(config: BotApiConfig, runId: string): Promise<unknown> {
  return desktopPost(config, `/hooks/api/jobs/runs/${encodeURIComponent(runId)}/pause`);
}

export async function resumeJobRun(config: BotApiConfig, runId: string): Promise<unknown> {
  return desktopPost(config, `/hooks/api/jobs/runs/${encodeURIComponent(runId)}/resume`);
}

export async function stopJobRun(config: BotApiConfig, runId: string): Promise<unknown> {
  return desktopPost(config, `/hooks/api/jobs/runs/${encodeURIComponent(runId)}/stop`);
}

// 12. Computer Use (read-only)

export interface SavedStepRecipe {
  id: string;
  name?: string;
  steps?: unknown[];
  updatedAt?: string;
}

export async function listSavedSteps(config: BotApiConfig): Promise<SavedStepRecipe[]> {
  const body = await desktopGet<{ recipes?: unknown }>(config, botPath(config, "/saved-steps"));
  return Array.isArray(body.recipes) ? (body.recipes as SavedStepRecipe[]) : [];
}

export interface ComputerFrame {
  id: string;
  kind?: string;
  name?: string;
  state?: string;
  frame?: string;
}

export async function listComputers(config: BotApiConfig): Promise<ComputerFrame[]> {
  const body = await desktopGet<{ computers?: unknown }>(config, "/hooks/api/computers/frames");
  return Array.isArray(body.computers) ? (body.computers as ComputerFrame[]) : [];
}

// 13. MCP servers
//
// What the desktop actually exposes, read from server/routes/mcp-servers.ts:
//   GET    /api/mcp/servers                     list (name, enabled; commands,
//           arguments and addresses are withheld — the settings list can hold
//           secrets, so the list carries none of them)
//   GET    /api/bots/:botId/mcp-servers         the servers for one bot
//           ({name, enabled, on, offFor?})
//   PATCH  /api/mcp/servers/:name               {enabled: boolean} turns a
//           server on or off ({apps: boolean} is the only other single-key
//           change); answers the full list. PUT replaces a server, DELETE
//           removes it, POST /api/mcp/servers/:name/test probes it.
//   All of those need the admin scope (a session or loopback caller) on the
//   app port (:8799). The extension talks to the webhook receiver (:8800)
//   with the owner key, so it can only reach them through a replay in
//   server/routes/bot-api-extended.ts — and that door has no MCP replay yet.
//   These methods therefore call the door paths below, following the Hub
//   convention, and surface needs_newer_server until the server adds the
//   replay. There is no GET for one server: detail is the list entry for
//   its name. server/routes/internal-mcp.ts is not an alternative: its
//   POST /api/internal/mcp-servers answers only a bot's own capability-gated
//   call and is never registered on the global route table.

export interface McpServer {
  name: string;
  enabled: boolean;
  /** "person" when the server is the person's own, else "team". */
  scope?: string;
  /** Whether the server has apps attached. */
  hasApps?: boolean;
  [key: string]: unknown;
}

export interface BotMcpServer {
  name: string;
  enabled: boolean;
  /** Whether the server is on for this bot. */
  on: boolean;
  offFor?: boolean;
}

export async function listMcpServers(config: BotApiConfig): Promise<McpServer[]> {
  const body = await desktopGet<{ servers?: unknown }>(config, "/hooks/api/mcp/servers");
  return Array.isArray(body.servers) ? (body.servers as McpServer[]) : [];
}

export async function listBotMcpServers(config: BotApiConfig): Promise<BotMcpServer[]> {
  const body = await desktopGet<{ servers?: unknown }>(config, botPath(config, "/mcp-servers"));
  return Array.isArray(body.servers) ? (body.servers as BotMcpServer[]) : [];
}

/** The list entry for one server, or null when the desktop has no server
 * by that name. */
export async function getMcpServer(config: BotApiConfig, name: string): Promise<McpServer | null> {
  const servers = await listMcpServers(config);
  return servers.find((server) => server.name === name) ?? null;
}

/** Turns a server on or off (PATCH {enabled} on the desktop route) and
 * returns the server's updated list entry, or null when it is gone. */
export async function setMcpServerEnabled(config: BotApiConfig, name: string, enabled: boolean): Promise<McpServer | null> {
  const body = await desktopPatch<{ servers?: unknown }>(
    config,
    `/hooks/api/mcp/servers/${encodeURIComponent(name)}`,
    { enabled },
  );
  const servers = Array.isArray(body.servers) ? (body.servers as McpServer[]) : [];
  return servers.find((server) => server.name === name) ?? null;
}

// 14. Admin activity (audit log)
//
// GET /api/admin-activity on the app port (:8799) lists the desktop's
// activity rows, with ?from&to&what&who&limit and a .csv form. Like the MCP
// routes above, the extension can only reach it through a replay in
// server/routes/bot-api-extended.ts — the door path below surfaces
// needs_newer_server until the server adds the replay. The panel's own
// local audit log (auto-applied edits, shell runs, checkpoint restores)
// lives in the Hub's Audit section and never needs the server.

export interface AdminActivityRow {
  at?: string;
  who?: string;
  what?: string;
  target?: string;
  detail?: string;
  [key: string]: unknown;
}

export async function listAdminActivity(config: BotApiConfig, params?: { from?: string; to?: string; what?: string; who?: string; limit?: number }): Promise<AdminActivityRow[]> {
  const query = new URLSearchParams();
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);
  if (params?.what) query.set("what", params.what);
  if (params?.who) query.set("who", params.who);
  if (params?.limit) query.set("limit", String(params.limit));
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  const body = await desktopGet<{ rows?: unknown; activity?: unknown }>(config, `/hooks/api/activity${suffix}`);
  const rows = Array.isArray(body.rows) ? body.rows : Array.isArray(body.activity) ? body.activity : [];
  return rows as AdminActivityRow[];
}
