/** Direct chat: the panel talks to a provider's own API with a key the person
 * pastes in — no desktop app, no bot, no engine sign-in. Keys live in
 * SecretStorage only; this module never logs one, not even masked. */

import * as crypto from "node:crypto";

export type DirectProvider =
  | "groq"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "xai"
  | "mistral"
  | "openrouter"
  | "ollama"
  | "lmstudio"
  | "custom"
  | "together"
  | "fireworks"
  | "azure"
  | "bedrock"
  | "vertex"
  | "copilot";
/** Every Direct provider that takes a DirectConfig, including the keyless
 * local ones (Ollama, LM Studio) and the not-yet-wired ones (Bedrock,
 * Vertex AI). Copilot is the only DirectProvider outside this union. */
export type KeyProvider =
  | "groq"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "xai"
  | "mistral"
  | "openrouter"
  | "ollama"
  | "lmstudio"
  | "custom"
  | "together"
  | "fireworks"
  | "azure"
  | "bedrock"
  | "vertex";

/** How the provider is called: most share OpenAI-compatible chat
 * completions, Gemini and Claude have their own shapes, Azure OpenAI is
 * chat completions behind a deployment path and an api-key header, Bedrock
 * is the Converse API behind SigV4, Vertex AI is generateContent behind a
 * service-account token, Copilot goes through VS Code's Language Model API
 * and takes no key at all. */
export type DirectClient = "chatCompletions" | "gemini" | "anthropic" | "azure" | "bedrock" | "vertex" | "copilot";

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
 * retires on 2026-12-01, and Claude Sonnet 4.5 retires on 2026-11-30.
 * Ollama and LM Studio list starting points only — what is actually
 * installed is discovered at runtime by listDirectModels, and any model
 * the person has pulled can be typed in as a custom ID. Azure, Bedrock
 * and Vertex AI carry no fixed list: Azure routes by deployment name,
 * Bedrock by inference-profile ID, and Vertex AI is not wired yet, so
 * their model is always user-supplied. */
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
    id: "openrouter",
    label: "OpenRouter",
    keyUrl: "https://openrouter.ai/keys",
    detail: "One key, hundreds of models — key from openrouter.ai",
    models: ["openai/gpt-oss-120b", "anthropic/claude-sonnet-5", "qwen/qwen3-coder"],
    defaultModel: "openai/gpt-oss-120b",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://openrouter.ai/api/v1",
  },
  {
    id: "ollama",
    label: "Ollama (local)",
    keyUrl: "",
    detail: "Local models — no key, needs Ollama running (ollama pull qwen3:8b first)",
    models: ["qwen3:8b", "llama3.2:3b", "llama3.1:8b"],
    defaultModel: "qwen3:8b",
    needsKey: false,
    client: "chatCompletions",
    baseUrl: "http://localhost:11434/v1",
  },
  {
    id: "lmstudio",
    label: "LM Studio (local)",
    keyUrl: "",
    detail: "Local models — no key, needs the LM Studio server running",
    models: ["openai/gpt-oss-20b", "openai/gpt-oss-120b"],
    defaultModel: "openai/gpt-oss-20b",
    needsKey: false,
    client: "chatCompletions",
    baseUrl: "http://localhost:1234/v1",
  },
  {
    id: "custom",
    label: "Custom OpenAI-compatible",
    keyUrl: "",
    detail: "Your own endpoint — set the base URL and key in settings",
    models: [],
    defaultModel: "",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "",
  },
  {
    id: "together",
    label: "Together AI",
    keyUrl: "https://api.together.ai/",
    detail: "Open-weight models — key from api.together.ai",
    models: ["meta-llama/Llama-3.3-70B-Instruct-Turbo", "Qwen/Qwen3-235B-A22B-Instruct-2507", "Qwen/Qwen3-Coder-480B-A35B-Instruct"],
    defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.together.xyz/v1",
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    keyUrl: "https://fireworks.ai/",
    detail: "Fast open-weight inference — key from fireworks.ai",
    models: [
      "accounts/fireworks/models/llama-v3p3-70b-instruct",
      "accounts/fireworks/models/deepseek-v3",
      "accounts/fireworks/models/deepseek-r1",
      "accounts/fireworks/models/qwen2p5-72b-instruct",
      "accounts/fireworks/models/mixtral-8x22b-instruct",
    ],
    defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct",
    needsKey: true,
    client: "chatCompletions",
    baseUrl: "https://api.fireworks.ai/inference/v1",
  },
  {
    id: "azure",
    label: "Azure OpenAI",
    keyUrl: "https://portal.azure.com/",
    detail: "Your deployment — endpoint + key, deployment name is the model",
    models: [],
    defaultModel: "",
    needsKey: true,
    client: "azure",
    baseUrl: "",
  },
  {
    id: "bedrock",
    label: "AWS Bedrock",
    keyUrl: "https://aws.amazon.com/bedrock/",
    detail: "Needs AWS credentials + region — not wired into the panel yet",
    models: [],
    defaultModel: "",
    needsKey: true,
    client: "bedrock",
    baseUrl: "",
  },
  {
    id: "vertex",
    label: "Google Vertex AI",
    keyUrl: "https://cloud.google.com/vertex-ai",
    detail: "Needs a service-account key + project + region — not wired into the panel yet",
    models: [],
    defaultModel: "",
    needsKey: true,
    client: "vertex",
    baseUrl: "",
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
    value === "openrouter" ||
    value === "ollama" ||
    value === "lmstudio" ||
    value === "custom" ||
    value === "together" ||
    value === "fireworks" ||
    value === "azure" ||
    value === "bedrock" ||
    value === "vertex" ||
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

/** One content part of a chat message: plain text, or an image the person
 * pasted into the panel (OpenAI-shaped image_url, data URL). Chat
 * completions and Azure pass parts through as-is; Gemini and Claude get
 * them converted to their own image shapes; Copilot and the Bot API take
 * text only, so images never reach them. */
export type DirectContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface DirectChatMessage {
  role: "system" | "user" | "assistant";
  content: string | DirectContentPart[];
}

/** The text of a message, whether it was written as a plain string or as
 * content parts. */
export function directTextContent(message: DirectChatMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

/** The system prompt of a message list, as plain text. */
export function directSystemPrompt(messages: DirectChatMessage[]): string {
  const system = messages.find((message) => message.role === "system");
  return system ? directTextContent(system) : "";
}

/** A message as Claude's Messages API wants it: a plain string stays a
 * string; content parts become text and image blocks. */
export function anthropicContent(message: DirectChatMessage): string | Array<{ type: string; text?: string; source?: { type: string; media_type: string; data: string } }> {
  if (typeof message.content === "string") return message.content;
  const blocks: Array<{ type: string; text?: string; source?: { type: string; media_type: string; data: string } }> = [];
  for (const part of message.content) {
    if (part.type === "text") blocks.push({ type: "text", text: part.text });
  }
  for (const image of directImageParts(message)) {
    blocks.push({ type: "image", source: { type: "base64", media_type: image.mimeType, data: image.data } });
  }
  return blocks;
}

/** Images in a message, as mime type + base64, parsed from data URLs. */
export function directImageParts(message: DirectChatMessage): Array<{ mimeType: string; data: string }> {
  if (typeof message.content === "string") return [];
  const images: Array<{ mimeType: string; data: string }> = [];
  for (const part of message.content) {
    if (part.type !== "image_url") continue;
    const match = part.image_url.url.match(/^data:([^;]+);base64,(.+)$/s);
    if (match) images.push({ mimeType: match[1], data: match[2] });
  }
  return images;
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

/** Providers that share OpenAI-compatible chat completions. The custom
 * provider has no fixed base: its URL comes from config.baseUrl, set from
 * the sanremes.customEndpointUrl setting. */
export type ChatCompletionsProvider =
  | "groq"
  | "openai"
  | "deepseek"
  | "xai"
  | "mistral"
  | "openrouter"
  | "ollama"
  | "lmstudio"
  | "custom"
  | "together"
  | "fireworks";

const CHAT_COMPLETIONS_BASES: Record<ChatCompletionsProvider, string> = {
  groq: "https://api.groq.com/openai/v1",
  openai: "https://api.openai.com/v1",
  deepseek: "https://api.deepseek.com/v1",
  xai: "https://api.x.ai/v1",
  mistral: "https://api.mistral.ai/v1",
  openrouter: "https://openrouter.ai/api/v1",
  ollama: "http://localhost:11434/v1",
  lmstudio: "http://localhost:1234/v1",
  custom: "",
  together: "https://api.together.xyz/v1",
  fireworks: "https://api.fireworks.ai/inference/v1",
};

/** The base URL a chat-completions call resolves to, after the caller's
 * override. Empty when the provider has no fixed base and none was given. */
export function chatCompletionsBase(provider: ChatCompletionsProvider, baseUrl?: string): string {
  return (baseUrl ?? CHAT_COMPLETIONS_BASES[provider]).replace(/\/+$/, "");
}

export function chatCompletionsEndpoint(provider: ChatCompletionsProvider, baseUrl?: string): string {
  const base = chatCompletionsBase(provider, baseUrl);
  return `${base}/chat/completions`;
}

/** Chat-completions auth: a bearer key when one is set, nothing at all
 * when it is not — the local providers take no key, and sending an empty
 * `Bearer ` header to them would be noise. */
export function chatCompletionsHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  return headers;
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

/** Groq, OpenAI, DeepSeek, xAI, Mistral, OpenRouter, Ollama, LM Studio,
 * Together AI, Fireworks and custom endpoints share the chat-completions
 * shape. */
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
  if (!chatCompletionsBase(config.provider, config.baseUrl)) {
    throw new DirectApiError("bad_request", "Set the custom endpoint URL first (sanremes.customEndpointUrl).");
  }
  const { status, body } = await postJson(
    chatCompletionsEndpoint(config.provider, config.baseUrl),
    {
      method: "POST",
      headers: chatCompletionsHeaders(config.key),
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
 * Consecutive same-role messages are merged into one. Text parts stay text;
 * pasted images become inlineData parts. */
export function geminiContents(messages: DirectChatMessage[]): Array<{ role: string; parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }> {
  const contents: Array<{ role: string; parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }> = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    const role = message.role === "assistant" ? "model" : "user";
    const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
    if (typeof message.content === "string") {
      parts.push({ text: message.content });
    } else {
      for (const part of message.content) {
        if (part.type === "text") parts.push({ text: part.text });
      }
      for (const image of directImageParts(message)) {
        parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
      }
    }
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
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
  const system = directSystemPrompt(messages);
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
  const system = directSystemPrompt(messages);
  const turns = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role, content: anthropicContent(message) }));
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

/** Server-sent events arrive in arbitrary TCP chunks, so the stream reader
 * buffers until a blank line closes an event. Returns the complete events
 * and whatever partial event is left over. */
export function splitSseEvents(buffer: string): { events: string[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const parts = normalized.split("\n\n");
  const rest = parts.pop() ?? "";
  return { events: parts.filter((event) => event.trim() !== ""), rest };
}

type SseDelta = { done: boolean; text: string };

function sseDataLines(event: string): string[] {
  return event
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim());
}

/** One chat-completions SSE event: `[DONE]` ends the stream, anything else
 * carries the next fragment in choices[0].delta.content. A malformed line
 * is skipped, never fatal — providers send heartbeat comments and the
 * occasional empty event. */
export function chatCompletionsDelta(event: string): SseDelta {
  let text = "";
  for (const data of sseDataLines(event)) {
    if (data === "[DONE]") return { done: true, text };
    try {
      const parsed = JSON.parse(data) as { choices?: Array<{ delta?: { content?: unknown } }> };
      const content = parsed.choices?.[0]?.delta?.content;
      if (typeof content === "string") text += content;
    } catch {
      continue;
    }
  }
  return { done: false, text };
}

/** One Gemini streamGenerateContent SSE event: the fragment is the joined
 * text parts of the first candidate. */
export function geminiDelta(event: string): SseDelta {
  let text = "";
  for (const data of sseDataLines(event)) {
    try {
      const parsed = JSON.parse(data) as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> };
      text += (parsed.candidates ?? [])
        .flatMap((candidate) => candidate.content?.parts ?? [])
        .map((part) => part.text)
        .filter((part): part is string => typeof part === "string")
        .join("");
    } catch {
      continue;
    }
  }
  return { done: false, text };
}

/** One Anthropic Messages stream event: only content_block_delta events
 * with a text_delta carry reply text; message_start, ping and message_stop
 * carry none. */
export function anthropicDelta(event: string): SseDelta {
  const eventType = event
    .split("\n")
    .find((line) => line.startsWith("event:"))
    ?.slice("event:".length)
    .trim();
  if (eventType !== undefined && eventType !== "content_block_delta") return { done: false, text: "" };
  let text = "";
  for (const data of sseDataLines(event)) {
    try {
      const parsed = JSON.parse(data) as { delta?: { type?: unknown; text?: unknown } };
      if (parsed.delta?.type === "text_delta" && typeof parsed.delta.text === "string") text += parsed.delta.text;
    } catch {
      continue;
    }
  }
  return { done: false, text };
}

async function streamSse(
  url: string,
  init: RequestInit,
  onToken: (token: string) => void,
  extract: (event: string) => SseDelta,
  mapError: (status: number, body: unknown) => DirectApiError,
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new DirectApiError("unreachable", "The provider did not answer in time. Check your network connection.");
    }
    throw new DirectApiError("unreachable", "Could not reach the provider. Check your network connection.");
  }
  if (response.status !== 200) {
    const body: unknown = await response.text().then((text) => {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return null;
      }
    });
    throw mapError(response.status, body);
  }
  if (!response.body) throw new DirectApiError("http_error", "The provider answered without a stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    if (done) break;
    const { events, rest } = splitSseEvents(buffer);
    buffer = rest;
    for (const event of events) {
      const delta = extract(event);
      if (delta.text) {
        text += delta.text;
        onToken(delta.text);
      }
      if (delta.done) return text;
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    const delta = extract(buffer);
    if (delta.text) {
      text += delta.text;
      onToken(delta.text);
    }
  }
  return text;
}

/** Chat-completions streaming: the same request as sendChatCompletions
 * with stream:true, fragments delivered to onToken as they arrive. */
export async function sendChatCompletionsStream(
  config: ChatCompletionsConfig,
  messages: DirectChatMessage[],
  onToken: (token: string) => void,
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  if (!chatCompletionsBase(config.provider, config.baseUrl)) {
    throw new DirectApiError("bad_request", "Set the custom endpoint URL first (sanremes.customEndpointUrl).");
  }
  return streamSse(
    chatCompletionsEndpoint(config.provider, config.baseUrl),
    {
      method: "POST",
      headers: chatCompletionsHeaders(config.key),
      body: JSON.stringify({ model: config.model, messages, stream: true }),
    },
    onToken,
    chatCompletionsDelta,
    (status, body) => chatCompletionsError(config.provider, status, body),
    opts,
  );
}

export function geminiStreamEndpoint(model: string, baseUrl?: string): string {
  const base = (baseUrl ?? GEMINI_BASE).replace(/\/+$/, "");
  return `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
}

/** Gemini streaming: streamGenerateContent with alt=sse, same contents and
 * systemInstruction shape as the non-streaming call. */
export async function sendGeminiStream(
  config: DirectConfig,
  messages: DirectChatMessage[],
  onToken: (token: string) => void,
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const system = directSystemPrompt(messages);
  const requestBody: Record<string, unknown> = { contents: geminiContents(messages) };
  if (system) requestBody.systemInstruction = { parts: [{ text: system }] };
  return streamSse(
    geminiStreamEndpoint(config.model, config.baseUrl),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.key },
      body: JSON.stringify(requestBody),
    },
    onToken,
    geminiDelta,
    geminiError,
    opts,
  );
}

/** Claude streaming: the Messages API with stream:true, text_delta
 * fragments delivered to onToken as they arrive. */
export async function sendAnthropicStream(
  config: DirectConfig,
  messages: DirectChatMessage[],
  onToken: (token: string) => void,
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const system = directSystemPrompt(messages);
  const turns = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role, content: anthropicContent(message) }));
  return streamSse(
    anthropicEndpoint(config.baseUrl),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.key,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({ model: config.model, max_tokens: ANTHROPIC_MAX_TOKENS, system, messages: turns, stream: true }),
    },
    onToken,
    anthropicDelta,
    anthropicError,
    opts,
  );
}

/** Azure OpenAI routes by deployment name, not model name: the model the
 * person picks IS the deployment name, and the endpoint is the resource
 * URL from settings. Auth is an api-key header, not a bearer token. */
const AZURE_API_VERSION = "2025-01-01-preview";

export function azureEndpoint(baseUrl: string | undefined, deployment: string): string {
  const base = (baseUrl ?? "").replace(/\/+$/, "");
  return `${base}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${AZURE_API_VERSION}`;
}

function azureError(status: number, body: unknown): DirectApiError {
  const detail = errorDetail(body, `Azure OpenAI answered ${status}.`);
  if (status === 401 || status === 403) {
    return new DirectApiError("invalid_key", "The Azure OpenAI key was rejected. Check it in the Azure portal.", status);
  }
  if (status === 429) {
    return new DirectApiError("rate_limited", "Rate limited — Azure OpenAI is throttling this deployment. Wait a bit and send again.", 429);
  }
  if (status === 404) {
    return new DirectApiError("bad_request", "That Azure deployment was not found — check the deployment name and endpoint.", 404);
  }
  if (status >= 400 && status < 500) return new DirectApiError("bad_request", detail, status);
  return new DirectApiError("http_error", detail, status);
}

export async function sendAzure(
  config: DirectConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  if (!config.baseUrl) {
    throw new DirectApiError("bad_request", "Set the Azure OpenAI endpoint first (sanremes.azureEndpointUrl).");
  }
  const { status, body } = await postJson(
    azureEndpoint(config.baseUrl, config.model),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": config.key },
      body: JSON.stringify({ messages }),
    },
    opts.timeoutMs ?? 60_000,
  );
  if (status === 200) {
    const text = (body as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
    if (typeof text === "string" && text) return text;
    throw new DirectApiError("http_error", "Azure OpenAI answered without any text.");
  }
  throw azureError(status, body);
}

export async function sendAzureStream(
  config: DirectConfig,
  messages: DirectChatMessage[],
  onToken: (token: string) => void,
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  if (!config.baseUrl) {
    throw new DirectApiError("bad_request", "Set the Azure OpenAI endpoint first (sanremes.azureEndpointUrl).");
  }
  return streamSse(
    azureEndpoint(config.baseUrl, config.model),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": config.key },
      body: JSON.stringify({ messages, stream: true }),
    },
    onToken,
    chatCompletionsDelta,
    azureError,
    opts,
  );
}

/** Bedrock and Vertex AI are not wired into the panel yet: Bedrock needs
 * an AWS access key, secret key and region, Vertex AI a service-account
 * key, project ID and region — three values each, where DirectConfig
 * carries one key. The panel says so plainly instead of failing with a
 * misleading key error. Bedrock's sender below is ready for the wiring;
 * Vertex AI has no sender yet. */
export const BEDROCK_NOT_WIRED =
  "Bedrock is not wired up yet — it needs an AWS access key, secret key and region, which the panel does not collect yet.";
export const VERTEX_NOT_WIRED =
  "Vertex AI is not wired up yet — it needs a service-account key, project ID and region, which the panel does not collect yet.";

async function getJson(url: string, headers: Record<string, string>, timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new DirectApiError("unreachable", "Could not reach the provider. Check your network connection.");
  }
  if (response.status !== 200) return null;
  return response.json().catch(() => null);
}

/** The models a provider actually serves, for the picker. Chat-completions
 * providers answer GET /models; Gemini answers GET /models on its own
 * base; Azure lists the resource's deployments; Claude has no list
 * endpoint, so its curated list is the answer; Bedrock and Vertex AI are
 * not wired yet and answer nothing. A failed live lookup falls back to
 * the curated list where one exists, so the picker still works. */
export async function listDirectModels(config: DirectConfig): Promise<string[]> {
  const info = directProviderInfo(config.provider);
  if (info.client === "anthropic") return [...info.models];
  if (info.client === "bedrock" || info.client === "vertex") return [];
  if (info.client === "azure") {
    if (!config.baseUrl) return [];
    const body = await getJson(`${config.baseUrl.replace(/\/+$/, "")}/openai/deployments?api-version=${AZURE_API_VERSION}`, { "api-key": config.key }, 15_000).catch(() => null);
    const ids = (body as { data?: Array<{ id?: unknown }> } | null)?.data
      ?.map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string");
    return ids ?? [];
  }
  if (info.client === "gemini") {
    const geminiBase = (config.baseUrl ?? GEMINI_BASE).replace(/\/+$/, "");
    const body = await getJson(`${geminiBase}/models`, { "x-goog-api-key": config.key }, 15_000).catch(() => null);
    const ids = (body as { models?: Array<{ name?: unknown }> } | null)?.models
      ?.map((entry) => (typeof entry.name === "string" ? entry.name.replace(/^models\//, "") : ""))
      .filter((id) => id !== "");
    return ids && ids.length > 0 ? ids : [...info.models];
  }
  const base = chatCompletionsBase(config.provider as ChatCompletionsProvider, config.baseUrl);
  if (!base) return [...info.models];
  const body = await getJson(`${base}/models`, chatCompletionsHeaders(config.key), 15_000).catch(() => null);
  const ids = (body as { data?: Array<{ id?: unknown }> } | null)?.data
    ?.map((entry) => entry.id)
    .filter((id): id is string => typeof id === "string");
  return ids && ids.length > 0 ? ids : [...info.models];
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
  if (client === "azure") return sendAzure(config, messages, opts);
  if (client === "bedrock") throw new DirectApiError("http_error", BEDROCK_NOT_WIRED);
  if (client === "vertex") throw new DirectApiError("http_error", VERTEX_NOT_WIRED);
  return sendChatCompletions({ provider: config.provider as ChatCompletionsProvider, model: config.model, key: config.key, baseUrl: config.baseUrl }, messages, opts);
}

/** Streaming entry point: same routing as sendDirectMessage, fragments
 * delivered to onToken as they arrive, full reply returned. Bedrock and
 * Vertex AI are not wired yet and fail plainly. */
export async function sendDirectMessageStream(
  config: DirectConfig,
  messages: DirectChatMessage[],
  onToken: (token: string) => void,
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const client = directProviderInfo(config.provider).client;
  if (client === "gemini") return sendGeminiStream(config, messages, onToken, opts);
  if (client === "anthropic") return sendAnthropicStream(config, messages, onToken, opts);
  if (client === "azure") return sendAzureStream(config, messages, onToken, opts);
  if (client === "bedrock") throw new DirectApiError("http_error", BEDROCK_NOT_WIRED);
  if (client === "vertex") throw new DirectApiError("http_error", VERTEX_NOT_WIRED);
  return sendChatCompletionsStream({ provider: config.provider as ChatCompletionsProvider, model: config.model, key: config.key, baseUrl: config.baseUrl }, messages, onToken, opts);
}

export interface BedrockConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  model: string;
  /** Test override: fake-server base URL. Production uses the regional runtime endpoint. */
  baseUrl?: string;
}

export function bedrockEndpoint(region: string, model: string, baseUrl?: string): string {
  const base = (baseUrl ?? `https://bedrock-runtime.${region}.amazonaws.com`).replace(/\/+$/, "");
  return `${base}/model/${encodeURIComponent(model)}/converse`;
}

/** AWS Signature Version 4, with Node's built-in crypto only. Signs one
 * request: canonical request, string to sign, HMAC-SHA256 key derivation.
 * The caller sends the returned headers with the request. */
export function signAwsRequest(request: {
  method: string;
  url: string;
  body: string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  now?: Date;
}): Record<string, string> {
  const parsed = new URL(request.url);
  const now = request.now ?? new Date();
  const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const payloadHash = crypto.createHash("sha256").update(request.body, "utf8").digest("hex");
  const headers: Record<string, string> = {
    host: parsed.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (request.sessionToken) headers["x-amz-security-token"] = request.sessionToken;
  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys.map((key) => `${key}:${headers[key].trim()}\n`).join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalQuery = [...parsed.searchParams.entries()]
    .sort(([aKey, aValue], [bKey, bValue]) => (aKey === bKey ? (aValue < bValue ? -1 : aValue > bValue ? 1 : 0) : aKey < bKey ? -1 : 1))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  const canonicalRequest = [request.method, parsed.pathname, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${request.region}/${request.service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, crypto.createHash("sha256").update(canonicalRequest, "utf8").digest("hex")].join("\n");
  const hmac = (key: Buffer | string, data: string): Buffer => crypto.createHmac("sha256", key).update(data, "utf8").digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${request.secretAccessKey}`, dateStamp), request.region), request.service), "aws4_request");
  const signature = crypto.createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  return {
    ...headers,
    Authorization: `AWS4-HMAC-SHA256 Credential=${request.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

function bedrockError(status: number, body: unknown): DirectApiError {
  const detail = errorDetail(body, `Bedrock answered ${status}.`);
  if (status === 403) {
    return new DirectApiError("invalid_key", "Bedrock rejected the AWS credentials. Check the access key, secret key and region.", 403);
  }
  if (status === 429) {
    return new DirectApiError("rate_limited", "Rate limited — Bedrock is throttling this model. Wait a bit and send again.", 429);
  }
  if (status === 400) return new DirectApiError("bad_request", detail, 400);
  return new DirectApiError("http_error", detail, status);
}

/** Bedrock's Converse API: one shape for every model, SigV4-signed, system
 * prompt as a system block, turns as user/assistant messages, reply text
 * in output.message.content. Ready for the panel wiring that collects the
 * access key, secret key and region — nothing in this module stores them. */
export async function sendBedrock(
  config: BedrockConfig,
  messages: DirectChatMessage[],
  opts: { timeoutMs?: number } = {},
): Promise<string> {
  const system = directSystemPrompt(messages);
  const turns = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role, content: [{ text: directTextContent(message) }] }));
  const requestBody: Record<string, unknown> = { messages: turns, inferenceConfig: { maxTokens: 8192 } };
  if (system) requestBody.system = [{ text: system }];
  const body = JSON.stringify(requestBody);
  const url = bedrockEndpoint(config.region, config.model, config.baseUrl);
  const signed = signAwsRequest({
    method: "POST",
    url,
    body,
    region: config.region,
    service: "bedrock",
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    sessionToken: config.sessionToken,
  });
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { ...signed, "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new DirectApiError("unreachable", "Bedrock did not answer in time. Check your network connection.");
    }
    throw new DirectApiError("unreachable", "Could not reach Bedrock. Check your network connection.");
  }
  const responseBody: unknown = await response.json().catch(() => null);
  if (response.status === 200) {
    const text = (responseBody as { output?: { message?: { content?: Array<{ text?: unknown }> } } }).output?.message?.content
      ?.map((block) => block.text)
      .filter((part): part is string => typeof part === "string")
      .join("");
    if (text) return text;
    throw new DirectApiError("http_error", "Bedrock answered without any text.");
  }
  throw bedrockError(response.status, responseBody);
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
