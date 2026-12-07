import { z } from "zod";
import type { ModelCatalog, ProviderDriver } from "../contracts.ts";
import { operatorEnvKey } from "../credential-env.ts";
import { createOpenAIChatRuntime } from "./openai-chat.ts";

const DEFAULT_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
// Google's pricing page, 2026-12-06: the current free-tier models carry a 1M-token context window.
const FREE_CONTEXT_WINDOW = 1_048_576;
/** Paid-only models: no free tier. The catalog labels them, and the free tier stays the default. */
const PAID_MODELS: ReadonlySet<string> = new Set(["gemini-4-carbon", "gemini-4-neon"]);
const EFFORT_LEVELS = ["low", "medium", "high"] as const;
const DEFAULT_MODELS: ModelCatalog = {
  default: "gemini-3.8-flash",
  options: [
    { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", contextWindow: FREE_CONTEXT_WINDOW, effortLevels: EFFORT_LEVELS },
    { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", contextWindow: FREE_CONTEXT_WINDOW, effortLevels: EFFORT_LEVELS },
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", contextWindow: FREE_CONTEXT_WINDOW, effortLevels: EFFORT_LEVELS },
    { id: "gemini-4-carbon", label: "Gemini 4 Carbon (paid)", contextWindow: FREE_CONTEXT_WINDOW, effortLevels: EFFORT_LEVELS },
    { id: "gemini-4-neon", label: "Gemini 4 Neon (paid)", contextWindow: FREE_CONTEXT_WINDOW, effortLevels: EFFORT_LEVELS },
  ],
};
const configSchema = z.object({
  url: z.string().trim().url().default(DEFAULT_URL),
  model: z.string().trim().min(1).optional(),
  tools: z.boolean().optional(),
});
type GeminiConfig = z.output<typeof configSchema>;

function decodeConfig(raw: unknown): GeminiConfig {
  const config = configSchema.parse(raw ?? {});
  config.url = config.url.replace(/\/+$/, "");
  const url = new URL(config.url);
  if (url.protocol !== "https:" && !(url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("Gemini requires HTTPS, except for a local test endpoint.");
  }
  return config;
}

const modelCard = z.object({
  id: z.string().trim().min(1),
  context_window: z.number().int().positive().optional(),
});
/** The compat endpoint also lists non-chat models (embeddings, image, live voice, video); Gemini 4 Argon is
 * deprecated and routes to Carbon, so it is never offered either. */
const NON_CHAT_MODELS = /^(?!gemini-)|embedding|imagen|veo|nano-banana|\blive\b|gemini-4-argon|tts|aqa/i;

export function geminiLabel(id: string): string {
  return PAID_MODELS.has(id) ? `${id} (paid)` : id;
}

/** A 429 that exhausted the runtime's retries is the free tier's limit, not a passing error: the harness holds the
 * engine, so the next turn falls over to a backup provider instead of failing there again. A `retryDelay` the provider
 * named sets the reset; without one the harness holds the engine for its unnamed-limit hour. */
export function geminiLimitFacts(text: string): { limit: "engine"; limitResetsAt?: number } | undefined {
  if (!/\b429\b|\brate.?limit\b/i.test(text)) return undefined;
  const retry = /(?:retry-delay|retry_after|retry-after)["'=: ]+(\d+(?:\.\d+)?)\s*s?/i.exec(text);
  const seconds = retry ? Number(retry[1]) : Number.NaN;
  return {
    limit: "engine",
    ...(Number.isFinite(seconds) && seconds > 0 ? { limitResetsAt: Date.now() + Math.round(seconds * 1000) } : {}),
  };
}

export const GeminiDriver: ProviderDriver<GeminiConfig> = {
  driverKind: "gemini",
  metadata: { displayName: "Gemini (API)", supportsMultipleInstances: true, access: "api" },
  models: DEFAULT_MODELS,
  install: {
    docsUrl: "https://aistudio.google.com/apikey",
    settings: "connections",
    signInCommand: "Get a free Gemini API key at Google AI Studio (free tier, no card), then save it in Settings → AI & models → Providers, or set GEMINI_API_KEY. No Claude, Codex or Grok subscription is needed.",
  },
  decodeConfig,
  defaultConfig: () => decodeConfig({}),
  async create(input) {
    const { config } = input;
    // A custom host must bring its own credential; the workspace key goes only to its configured endpoint.
    const apiKey = (input.environment.GEMINI_API_KEY ?? input.environment.GOOGLE_API_KEY ??
      (config.url === DEFAULT_URL ? (operatorEnvKey("GEMINI_API_KEY") ?? operatorEnvKey("GOOGLE_API_KEY")) : undefined) ?? "").trim();
    const known = new Map(DEFAULT_MODELS.options.map(option => [option.id, option]));
    const withConfiguredModel = (options: ModelCatalog["options"]): ModelCatalog => {
      const preferred = config.model ?? DEFAULT_MODELS.default;
      if (config.model && !options.some(option => option.id === config.model)) {
        options = [{ id: config.model, label: geminiLabel(config.model) }, ...options];
      }
      return { default: options.some(option => option.id === preferred) ? preferred : options[0].id, options };
    };
    let catalog = withConfiguredModel(DEFAULT_MODELS.options);
    const refreshModels = async () => {
      if (!apiKey) return;
      try {
        const response = await fetch(`${config.url}/models`, {
          headers: { authorization: `Bearer ${apiKey}` }, redirect: "error",
          signal: AbortSignal.timeout(8_000),
        });
        if (!response.ok) return;
        const rows = z.object({ data: z.array(z.unknown()) }).parse(await response.json()).data;
        const options: ModelCatalog["options"] = [];
        const seen = new Set<string>();
        for (const row of rows) {
          const parsed = modelCard.safeParse(row);
          if (!parsed.success || NON_CHAT_MODELS.test(parsed.data.id) || seen.has(parsed.data.id)) continue;
          const { id, context_window } = parsed.data;
          seen.add(id);
          const knownOption = known.get(id);
          options.push(knownOption ?? { id, label: geminiLabel(id), ...(context_window ? { contextWindow: context_window } : {}), effortLevels: EFFORT_LEVELS });
        }
        if (options.length) catalog = withConfiguredModel(options);
      } catch {}
    };
    if (apiKey) void refreshModels();
    return createOpenAIChatRuntime({
      input, driverKind: "gemini", apiKey, apiUrl: config.url,
      tools: config.tools, models: () => catalog, refreshModels, reasoning: true,
      computerUse: true, imageInput: () => true,
      effortRequest: (_model, effort) => ({ reasoning_effort: effort }),
      requestBody: (model, messages, stream) => ({ model, messages, stream }),
      httpErrorLabel: "Gemini",
      // Fixed words, never the provider's own detail: its 429 says "check quota", which the retry
      // classifier reads as a spent quota (terminal) instead of a rate limit (transient, retried).
      plainRefusal: (status) => status === 429
        ? "Gemini HTTP 429: the free tier hit its rate limit. Wait a minute, then run it again, or switch to another AI."
        : undefined,
      limitFacts: geminiLimitFacts,
      missingKeyError: "Save a free Gemini API key from Google AI Studio in Settings → AI & models → Providers, or set GEMINI_API_KEY.",
      unavailableReason: "No Gemini API key — open Settings → AI & models → Providers.",
      timeoutMs: 180_000, billing: "metered", includeUsageInCompleted: true,
      retryScale: Number(process.env.FAKE_GEMINI_RETRY_SCALE ?? "1"),
      nativeLog: {
        source: "gemini.chat.completions",
        outgoing: (_turn, messages, model) => ({ model, messageCount: messages.length }),
        incoming: ({ text, reasoning, usage }) => ({ textLength: text.length, reasoningLength: reasoning.length, usage }),
      },
    });
  },
};
