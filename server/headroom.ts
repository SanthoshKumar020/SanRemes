// Headroom (https://github.com/headroomlabs-ai/headroom, Apache License 2.0) compresses tool outputs, logs, JSON and
// RAG chunks before they reach the LLM. The `headroom-ai` TypeScript SDK talks to the local Headroom proxy
// (http://localhost:8787, from the Python `headroom-ai[proxy]` package); when no proxy answers, every call here
// returns the text untouched with zero saved, so a turn never fails because compression could not run.
import type { TaskUsage } from "../shared/wire.ts";
import type { Store } from "./store.ts";

/** A proxy round trip is only worth it once the text is long enough to save real tokens. */
export const HEADROOM_MIN_CHARS = 2_000;
/** The engine fetches a saved result with a 3 s timeout, so compression must give up well inside it. */
export const HEADROOM_TIMEOUT_MS = 2_000;
/** After a failed attempt, stop trying for a while instead of paying a timeout on every tool result. */
export const HEADROOM_COOLDOWN_MS = 60_000;

export interface HeadroomCompression {
  text: string;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  compressed: boolean;
}

export interface HeadroomSdkResult {
  messages: Array<{ content?: unknown }>;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  compressed: boolean;
}

export type HeadroomSdkCompress = (
  messages: Array<{ role: "tool"; content: string }>,
  options: { model?: string; baseUrl?: string; fallback?: boolean; timeout?: number; retries?: number },
) => Promise<HeadroomSdkResult>;

export interface HeadroomCompressorOptions {
  compress?: HeadroomSdkCompress;
  now?: () => number;
  minChars?: number;
  timeoutMs?: number;
  cooldownMs?: number;
  baseUrl?: string;
  model?: string;
}

/** Rough token count, for the skip decision only; reported savings always come from the SDK itself. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function passthrough(text: string): HeadroomCompression {
  const tokens = estimateTokens(text);
  return { text, tokensBefore: tokens, tokensAfter: tokens, tokensSaved: 0, compressed: false };
}

export class HeadroomCompressor {
  private readonly compressOverride?: HeadroomSdkCompress;
  private readonly now: () => number;
  private readonly minChars: number;
  private readonly timeoutMs: number;
  private readonly cooldownMs: number;
  private readonly baseUrl?: string;
  private readonly model?: string;
  private sdk: HeadroomSdkCompress | null | undefined;
  private coolUntil = 0;

  constructor(options: HeadroomCompressorOptions = {}) {
    this.compressOverride = options.compress;
    this.now = options.now ?? Date.now;
    this.minChars = options.minChars ?? HEADROOM_MIN_CHARS;
    this.timeoutMs = options.timeoutMs ?? HEADROOM_TIMEOUT_MS;
    this.cooldownMs = options.cooldownMs ?? HEADROOM_COOLDOWN_MS;
    this.baseUrl = options.baseUrl ?? process.env.HEADROOM_BASE_URL;
    this.model = options.model;
  }

  private async sdkCompress(): Promise<HeadroomSdkCompress | null> {
    if (this.compressOverride) return this.compressOverride;
    if (this.sdk !== undefined) return this.sdk;
    try {
      const loaded = await import("headroom-ai");
      this.sdk = loaded.compress as HeadroomSdkCompress;
    } catch {
      this.sdk = null;
    }
    return this.sdk;
  }

  /** Compress, never summarise away facts: the SDK rewrites structure, the original stays saved whole, and any
   * failure, empty result or longer output returns the input unchanged. */
  async compressText(text: string): Promise<HeadroomCompression> {
    if (text.length < this.minChars || this.now() < this.coolUntil) return passthrough(text);
    const compress = await this.sdkCompress();
    if (!compress) return passthrough(text);
    try {
      const result = await compress([{ role: "tool", content: text }],
        { ...(this.model ? { model: this.model } : {}), ...(this.baseUrl ? { baseUrl: this.baseUrl } : {}),
          fallback: true, timeout: this.timeoutMs, retries: 0 });
      const content = result.messages[0]?.content;
      if (typeof content !== "string" || !content || content.length >= text.length || result.tokensSaved <= 0) {
        return passthrough(text);
      }
      return {
        text: content,
        tokensBefore: result.tokensBefore,
        tokensAfter: result.tokensAfter,
        tokensSaved: result.tokensSaved,
        compressed: true,
      };
    } catch {
      this.coolUntil = this.now() + this.cooldownMs;
      return passthrough(text);
    }
  }
}

export const headroomCompressor = new HeadroomCompressor();

export function compressContextText(text: string): Promise<HeadroomCompression> {
  return headroomCompressor.compressText(text);
}

/** The client's usage record, plus the input tokens compression saved on this thread's turns. The wire type gains
 * the field when the phone protocol next changes; until then it rides as an extra JSON property. */
export type UsageWithSavings = TaskUsage & { tokensSaved?: number };

export function addCompressionSaving(usage: TaskUsage | undefined, saved: number): UsageWithSavings {
  const prev = usage as UsageWithSavings | undefined;
  return {
    ...(usage ?? { input: 0, output: 0, costUsd: null, turns: 0 }),
    tokensSaved: (prev?.tokensSaved ?? 0) + saved,
  };
}

export interface CompressionSaving {
  botId: string;
  threadId: string;
  tokensSaved: number;
}

/** Fold a turn's compression saving into the thread's usage without touching its turn count. */
export function createCompressionRecorder(
  store: Pick<Store, "taskByThread" | "patchTask">,
): (saving: CompressionSaving) => void {
  return ({ botId, threadId, tokensSaved }) => {
    if (!(tokensSaved > 0)) return;
    const task = store.taskByThread(botId, threadId);
    if (!task) return;
    store.patchTask(botId, threadId, { usage: addCompressionSaving(task.usage, tokensSaved) });
  };
}
