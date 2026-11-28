/** Direct chat: the panel talks to a provider's own API with a key the person
 * pastes in — no desktop app, no bot, no engine sign-in. Keys live in
 * SecretStorage only; this module never logs one, not even masked. */

export type DirectProvider = "groq" | "gemini" | "openai" | "copilot";
export type KeyProvider = "groq" | "gemini" | "openai";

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
}

export const DIRECT_PROVIDERS: readonly DirectProviderInfo[] = [
  {
    id: "groq",
    label: "Groq",
    keyUrl: "https://console.groq.com/keys",
    detail: "Free tier — fast. Key from console.groq.com",
    models: ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"],
    defaultModel: "openai/gpt-oss-120b",
    needsKey: true,
  },
  {
    id: "gemini",
    label: "Google Gemini",
    keyUrl: "https://aistudio.google.com/apikey",
    detail: "Free tier — key from Google AI Studio",
    models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"],
    defaultModel: "gemini-2.5-flash",
    needsKey: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    detail: "Pay-as-you-go — key from platform.openai.com",
    models: ["gpt-4o-mini", "gpt-4o"],
    defaultModel: "gpt-4o-mini",
    needsKey: true,
  },
  {
    id: "copilot",
    label: "GitHub Copilot (sign in with GitHub)",
    keyUrl: "",
    detail: "No API key — sign in with GitHub in the Copilot Chat extension",
    models: [],
    defaultModel: "",
    needsKey: false,
  },
];

export function directProviderInfo(id: DirectProvider): DirectProviderInfo {
  return DIRECT_PROVIDERS.find((entry) => entry.id === id) ?? DIRECT_PROVIDERS[0];
}

/** An unknown stored value fails closed to Groq, the free default. */
export function parseDirectProvider(value: unknown): DirectProvider {
  if (value === "gemini" || value === "openai" || value === "copilot") return value;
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

const GROQ_BASE = "https://api.groq.com/openai/v1";
const OPENAI_BASE = "https://api.openai.com/v1";
const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

export function chatCompletionsEndpoint(provider: "groq" | "openai", baseUrl?: string): string {
  const base = (baseUrl ?? (provider === "groq" ? GROQ_BASE : OPENAI_BASE)).replace(/\/+$/, "");
  return `${base}/chat/completions`;
}

export function geminiEndpoint(model: string, baseUrl?: string): string {
  const base = (baseUrl ?? GEMINI_BASE).replace(/\/+$/, "");
  return `${base}/models/${encodeURIComponent(model)}:generateContent`;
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

function chatCompletionsError(provider: "groq" | "openai", status: number, body: unknown): DirectApiError {
  const detail = errorDetail(body, `The provider answered ${status}.`);
  if (status === 401) {
    return new DirectApiError(
      "invalid_key",
      provider === "groq"
        ? "The Groq key was rejected. Check it at console.groq.com — Groq keys start with gsk_."
        : "The OpenAI key was rejected. Check it at platform.openai.com.",
      401,
    );
  }
  if (status === 429) {
    return new DirectApiError("rate_limited", "Rate limited — the provider is throttling this key. Wait a bit and send again.", 429);
  }
  if (status >= 400 && status < 500) return new DirectApiError("bad_request", detail, status);
  return new DirectApiError("http_error", detail, status);
}

/** Groq and OpenAI share the chat-completions shape. */
export interface ChatCompletionsConfig {
  provider: "groq" | "openai";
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

/** One entry point for the key providers: Gemini takes its own shape, Groq
 * and OpenAI share chat completions. Copilot has no key and never reaches
 * here — it goes through the Language Model API instead. */
export async function sendDirectMessage(
  config: DirectConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  if (config.provider === "gemini") return sendGemini(config, messages, opts);
  return sendChatCompletions({ provider: config.provider, model: config.model, key: config.key, baseUrl: config.baseUrl }, messages, opts);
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
