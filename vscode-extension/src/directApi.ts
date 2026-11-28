/** Direct chat: the panel talks to a provider's own API with a key the person
 * pastes in — no desktop app, no bot, no engine sign-in. Keys live in
 * SecretStorage only; this module never logs one, not even masked. */

export type DirectProvider = "groq" | "gemini" | "openai" | "anthropic" | "deepseek" | "xai" | "mistral" | "copilot";
export type KeyProvider = "groq" | "gemini" | "openai" | "anthropic" | "deepseek" | "xai" | "mistral";

/** How the provider is called: most share OpenAI-compatible chat
 * completions, Gemini and Claude have their own shapes, Copilot goes
 * through VS Code's Language Model API and takes no key at all. */
export type DirectClient = "chatCompletions" | "gemini" | "anthropic" | "copilot";

export interface DirectProviderInfo {
  id: DirectProvider;
  label: string;
  /** Where the key comes from; empty when no key is needed. */
  keyUrl: string;
  /** One line for the provider picker. */
  detail: string;
  /** Fixed model list; empty when the models are discovered at runtime. */
  models: readonly string[];
  defaultModel: string;
  needsKey: boolean;
  client: DirectClient;
  /** Chat-completions base URL; empty for Gemini, Claude and Copilot. */
  baseUrl: string;
}

/** Model IDs verified against each provider's docs on 2026-11-29. The
 * landscape moves fast, and this table already caught three live breaks:
 * Groq's Llama models went enterprise-only on 2026-08-16, Gemini 2.5
 * retires on 2026-12-01, and Claude Sonnet 4.5 retires on 2026-11-30. */
export const DIRECT_PROVIDERS: readonly DirectProviderInfo[] = [
  {
    id: "groq",
    label: "Groq",
    keyUrl: "https://console.groq.com/keys",
    detail: "Free tier — fast. Key from console.groq.com",
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    defaultModel: "openai/gpt-oss-120b",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.groq.com/openai/v1",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    keyUrl: "https://aistudio.google.com/apikey",
    detail: "Free tier — key from Google AI Studio",
    models: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-4-neon"],
    defaultModel: "gemini-3.8-flash",
    needsKey: true,
    client: "gemini",
    baseUrl: "",
  },
  {
    id: "openai",
    label: "OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    detail: "Pay-as-you-go — key from platform.openai.com",
    models: ["gpt-6-luna", "gpt-4o-mini"],
    defaultModel: "gpt-6-luna",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.openai.com/v1",
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    keyUrl: "https://console.anthropic.com/settings/keys",
    detail: "Pay-as-you-go — key from console.anthropic.com",
    models: ["claude-sonnet-5", "claude-opus-4-8"],
    defaultModel: "claude-sonnet-5",
    needsKey: true,
    client: "anthropic",
    baseUrl: "",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    keyUrl: "https://platform.deepseek.com/api_keys",
    detail: "Very cheap — key from platform.deepseek.com",
    models: ["deepseek-chat", "deepseek-reasoner", "deepseek-v4-pro"],
    defaultModel: "deepseek-chat",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.deepseek.com/v1",
  },
  {
    id: "xai",
    label: "xAI Grok",
    keyUrl: "https://console.x.ai",
    detail: "Pay-as-you-go — key from console.x.ai",
    models: ["grok-4.7", "grok-4.3"],
    defaultModel: "grok-4.7",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.x.ai/v1",
  },
  {
    id: "mistral",
    label: "Mistral",
    keyUrl: "https://console.mistral.ai/api-keys",
    detail: "Pay-as-you-go — key from console.mistral.ai",
    models: ["mistral-large-4", "mistral-small-latest"],
    defaultModel: "mistral-large-4",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.mistral.ai/v1",
  },
  {
    id: "copilot",
    label: "GitHub Copilot (sign in with GitHub)",
    keyUrl: "",
    detail: "No API key — sign in with GitHub in the Copilot Chat extension",
    models: [],
    defaultModel: "",
    needsKey: false,
    client: "copilot",
    baseUrl: "",
  },
];

/** Model IDs that no longer answer (or stop within days of 2026-11-29):
 * Groq's Llama models went enterprise-only 2026-08-16, Gemini 2.0 retired
 * 2026-06-01 and Gemini 2.5 Pro/Flash stop 2026-12-01 (requests are routed
 * to newer models), Claude Sonnet 4.5 retires 2026-11-30. A stored one
 * falls back to the provider's default instead of failing every turn.
 * gemini-2.5-flash-lite is NOT here — Google says it is not deprecated and
 * remains available. gpt-4o-mini and gpt-4o are NOT here either — they
 * still answer on the OpenAI API until 2027-01-14, so a stored one keeps
 * working. */
export const RETIRED_DIRECT_MODELS: ReadonlySet<string> = new Set([
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.5-flash",
  "claude-sonnet-4-5",
  "claude-sonnet-4-5-20250929",
]);

export function isRetiredDirectModel(model: string): boolean {
  return RETIRED_DIRECT_MODELS.has(model);
}

export function directProviderInfo(id: DirectProvider): DirectProviderInfo {
  return DIRECT_PROVIDERS.find((entry) => entry.id === id) ?? DIRECT_PROVIDERS[0];
}

/** An unknown stored value fails closed to Groq, the free default. */
export function parseDirectProvider(value: unknown): DirectProvider {
  if (
    value === "gemini" ||
    value === "openai" ||
    value === "anthropic" ||
    value === "deepseek" ||
    value === "xai" ||
    value === "mistral" ||
    value === "copilot"
  )
    return value;
  return "groq";
}

export type ChatMode = "bot" | "direct";

/** An unknown stored value fails closed to Bot API mode, the old behaviour. */
export function parseChatMode(value: unknown): ChatMode {
  return value === "direct" ? "direct" : "bot";
}

export interface DirectChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface DirectConfig {
  provider: KeyProvider;
  model: string;
  key: string;
  /** Test override: fake-server base URL. Production uses the provider default. */
  baseUrl?: string;
}

export type DirectApiErrorCode = "invalid_key" | "rate_limited" | "unreachable" | "bad_request" | "http_error";

export class DirectApiError extends Error {
  readonly code: DirectApiErrorCode;
  readonly httpStatus?: number;
  constructor(code: DirectApiErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = "DirectApiError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/** Last four characters, for display only — never a whole key, and nothing
 * at all when there is no key. */
export function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 4) return "••••";
  return `••••${key.slice(-4)}`;
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const ANTHROPIC_BASE = "https://api.anthropic.com/v1";
/** Anthropic's version header for the Messages API. No temperature or
 * sampling options are sent: newer API versions reject them on recent
 * Claude models. */
const ANTHROPIC_VERSION = "2023-06-01";
/** Claude's Messages API requires max_tokens on every call. */
const ANTHROPIC_MAX_TOKENS = 8192;

/** Providers that share OpenAI-compatible chat completions. */
export type ChatCompletionsProvider = "groq" | "openai" | "deepseek" | "xai" | "mistral";

const CHAT_COMPLETIONS_BASES: Record<ChatCompletionsProvider, string> = {
  groq: "https://api.groq.com/openai/v1",
  openai: "https://api.openai.com/v1",
  deepseek: "https://api.deepseek.com/v1",
  xai: "https://api.x.ai/v1",
  mistral: "https://api.mistral.ai/v1",
};

export function chatCompletionsEndpoint(provider: ChatCompletionsProvider, baseUrl?: string): string {
  const base = (baseUrl ?? CHAT_COMPLETIONS_BASES[provider]).replace(/\/+$/, "");
  return `${base}/chat/completions`;
}

export function geminiEndpoint(model: string, baseUrl?: string): string {
  const base = (baseUrl ?? GEMINI_BASE).replace(/\/+$/, "");
  return `${base}/models/${encodeURIComponent(model)}:generateContent`;
}

export function anthropicEndpoint(baseUrl?: string): string {
  const base = (baseUrl ?? ANTHROPIC_BASE).replace(/\/+$/, "");
  return `${base}/messages`;
}

type ErrorBody = { error?: { message?: unknown; status?: unknown } | string };

function errorDetail(body: unknown, fallback: string): string {
  const raw = (body ?? {}) as ErrorBody;
  const detail = raw.error;
  if (typeof detail === "string" && detail) return detail;
  if (detail && typeof detail === "object" && typeof detail.message === "string" && detail.message) return detail.message;
  return fallback;
}

function errorStatus(body: unknown): string {
  const raw = (body ?? {}) as ErrorBody;
  const detail = raw.error;
  return detail && typeof detail !== "string" && typeof detail.status === "string" ? detail.status : "";
}

async function postJson(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new DirectApiError("unreachable", "The provider did not answer in time. Check your network connection.");
    }
    throw new DirectApiError("unreachable", "Could not reach the provider. Check your network connection.");
  }
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

function chatCompletionsError(provider: ChatCompletionsProvider, status: number, body: unknown): DirectApiError {
  const detail = errorDetail(body, `The provider answered ${status}.`);
  const info = directProviderInfo(provider);
  if (status === 401) {
    return new DirectApiError(
      "invalid_key",
      provider === "groq"
        ? "The Groq key was rejected. Check it at console.groq.com — Groq keys start with gsk_."
        : `The ${info.label} key was rejected. Check it at ${info.keyUrl}.`,
      401,
    );
  }
  if (status === 429) {
    return new DirectApiError("rate_limited", `Rate limited — ${info.label} is throttling this key. Wait a bit and send again.`, 429);
  }
  if (status >= 400 && status < 500) return new DirectApiError("bad_request", detail, status);
  return new DirectApiError("http_error", detail, status);
}

/** Groq, OpenAI, DeepSeek, xAI and Mistral share the chat-completions shape. */
export interface ChatCompletionsConfig {
  provider: ChatCompletionsProvider;
  model: string;
  key: string;
  baseUrl?: string;
}

export async function sendChatCompletions(
  config: ChatCompletionsConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const { status, body } = await postJson(
    chatCompletionsEndpoint(config.provider, config.baseUrl),
    {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.model, messages }),
    },
    opts.timeoutMs ?? 60_000,
  );
  if (status === 200) {
    const text = (body as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
    if (typeof text === "string" && text) return text;
    throw new DirectApiError("http_error", "The provider answered without any text.");
  }
  throw chatCompletionsError(config.provider, status, body);
}

/** Gemini contents: roles are user/model, alternating, starting with user.
 * Consecutive same-role messages are merged into one. */
export function geminiContents(messages: DirectChatMessage[]): Array<{ role: string; parts: Array<{ text: string }> }> {
  const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    const role = message.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push({ text: message.content });
    else contents.push({ role, parts: [{ text: message.content }] });
  }
  if (contents.length > 0 && contents[0].role !== "user") contents.shift();
  return contents;
}

function geminiError(status: number, body: unknown): DirectApiError {
  const detail = errorDetail(body, `Gemini answered ${status}.`);
  const apiStatus = errorStatus(body);
  if (status === 429) {
    return new DirectApiError("rate_limited", "Rate limited — Gemini is throttling this key. Wait a bit and send again.", 429);
  }
  if (status === 400 || status === 401 || status === 403) {
    if (apiStatus === "UNAUTHENTICATED" || /api key/i.test(detail)) {
      return new DirectApiError("invalid_key", "The Gemini key was rejected. Check it at Google AI Studio (aistudio.google.com).", status);
    }
    return new DirectApiError("bad_request", detail, status);
  }
  if (status === 404) {
    return new DirectApiError("bad_request", "That Gemini model was not found — pick another model.", 404);
  }
  return new DirectApiError("http_error", detail, status);
}

/** Gemini's generateContent shape: key in the header, system prompt as a
 * systemInstruction, contents as user/model parts. */
export async function sendGemini(
  config: DirectConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const system = messages.find((message) => message.role === "system")?.content ?? "";
  const requestBody: Record<string, unknown> = { contents: geminiContents(messages) };
  if (system) requestBody.systemInstruction = { parts: [{ text: system }] };
  const { status, body } = await postJson(
    geminiEndpoint(config.model, config.baseUrl),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.key },
      body: JSON.stringify(requestBody),
    },
    opts.timeoutMs ?? 60_000,
  );
  if (status === 200) {
    const candidates = (body as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> }).candidates ?? [];
    const text = candidates
      .flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => part.text)
      .filter((part): part is string => typeof part === "string")
      .join("");
    if (text) return text;
    throw new DirectApiError("http_error", "Gemini answered without any text.");
  }
  throw geminiError(status, body);
}

function anthropicError(status: number, body: unknown): DirectApiError {
  const detail = errorDetail(body, `Claude answered ${status}.`);
  if (status === 401) {
    return new DirectApiError("invalid_key", "The Claude key was rejected. Check it at console.anthropic.com.", 401);
  }
  if (status === 429) {
    return new DirectApiError("rate_limited", "Rate limited — Anthropic is throttling this key. Wait a bit and send again.", 429);
  }
  if (status === 400) return new DirectApiError("bad_request", detail, 400);
  return new DirectApiError("http_error", detail, status);
}

/** Claude's Messages API: key and version in headers, system prompt as a
 * top-level field, turns as user/assistant messages, and the reply as
 * content blocks — only text blocks carry the answer. max_tokens is
 * required on every call. */
export async function sendAnthropic(
  config: DirectConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const system = messages.find((message) => message.role === "system")?.content ?? "";
  const turns = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role, content: message.content }));
  const { status, body } = await postJson(
    anthropicEndpoint(config.baseUrl),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.key,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({ model: config.model, max_tokens: ANTHROPIC_MAX_TOKENS, system, messages: turns }),
    },
    opts.timeoutMs ?? 60_000,
  );
  if (status === 200) {
    const content = (body as { content?: Array<{ type?: unknown; text?: unknown }> }).content ?? [];
    const text = content
      .filter((block): block is { type: "text"; text: string } => block.type === "text" && typeof block.text === "string")
      .map((block) => block.text)
      .join("");
    if (text) return text;
    throw new DirectApiError("http_error", "Claude answered without any text.");
  }
  throw anthropicError(status, body);
}

/** One entry point for the key providers, routed by the provider's client
 * kind. Copilot has no key and never reaches here — it goes through the
 * Language Model API instead. */
export async function sendDirectMessage(
  config: DirectConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const client = directProviderInfo(config.provider).client;
  if (client === "gemini") return sendGemini(config, messages, opts);
  if (client === "anthropic") return sendAnthropic(config, messages, opts);
  return sendChatCompletions({ provider: config.provider as ChatCompletionsProvider, model: config.model, key: config.key, baseUrl: config.baseUrl }, messages, opts);
}

export type DirectProbeResult = { ok: true } | { ok: false; code: DirectApiErrorCode; message: string };

/** A tiny probe: any reply at all proves the key and the model work. */
export async function probeDirect(config: DirectConfig): Promise<DirectProbeResult> {
  try {
    await sendDirectMessage(
      config,
      [
        { role: "system", content: "Reply with exactly OK." },
        { role: "user", content: "Reply with OK" },
      ],
      { timeoutMs: 15_000 },
    );
    return { ok: true };
  } catch (error) {
    if (error instanceof DirectApiError) return { ok: false, code: error.code, message: error.message };
    return { ok: false, code: "unreachable", message: error instanceof Error ? error.message : "Could not reach the provider." };
  }
}

/** The smallest slice of SecretStorage this module touches, so tests can pass
 * a Map-backed fake instead of the real store. */
export interface SecretStorageShape {
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
  delete(key: string): PromiseLike<void>;
}

export function directKeySecretName(provider: KeyProvider): string {
  return `sanremes.directKey.${provider}`;
}

/** Per-provider keys in SecretStorage only — never a file, never a log. */
export class DirectKeyStore {
  constructor(private readonly secrets: SecretStorageShape) {}

  get(provider: KeyProvider): Promise<string | undefined> {
    return Promise.resolve(this.secrets.get(directKeySecretName(provider)));
  }

  async set(provider: KeyProvider, key: string): Promise<void> {
    await this.secrets.store(directKeySecretName(provider), key);
  }

  async delete(provider: KeyProvider): Promise<void> {
    await this.secrets.delete(directKeySecretName(provider));
  }
}
