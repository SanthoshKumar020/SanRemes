/** Inline autocomplete: short completions from the same Direct providers the
 * chat uses, through a small fast model. No vscode import: the host adapts
 * a Direct provider to AutocompleteProvider and registers the engine as the
 * InlineCompletionItemProvider, so plain-Node tests can pass a fake. The
 * feature is opt-in (sanremes.inlineAutocomplete, default off) and degrades
 * plainly when no provider is configured. Never sends the whole file: the
 * prefix and suffix are capped before they reach the provider. */

import { sendDirectMessage, type DirectChatMessage, type DirectConfig } from "./directApi";

export interface AutocompleteRequest {
  /** Text before the cursor, capped by the engine before it is sent. */
  prefix: string;
  /** Text after the cursor, capped by the engine before it is sent. */
  suffix: string;
  filePath: string;
  languageId: string;
}

/** The one call the engine needs. The host builds this from a Direct
 * provider (small, fast model) or from Copilot's Language Model API. */
export interface AutocompleteProvider {
  complete(request: AutocompleteRequest, signal: AbortSignal): Promise<string | null>;
}

export type AutocompleteResult =
  | { status: "ok"; text: string }
  | { status: "empty" }
  | { status: "unavailable"; reason: string };

/** Characters of file context sent to the provider: the end of the prefix
 * and the start of the suffix. */
export const MAX_AUTOCOMPLETE_PREFIX_CHARS = 2000;
export const MAX_AUTOCOMPLETE_SUFFIX_CHARS = 500;
/** A completion is short: at most this many characters over three lines. */
export const MAX_COMPLETION_CHARS = 200;
export const MAX_COMPLETION_LINES = 3;
/** Milliseconds of quiet typing before a completion is requested. */
export const AUTOCOMPLETE_DEBOUNCE_MS = 300;
/** Cached completions, keyed by file and prefix. */
export const AUTOCOMPLETE_CACHE_SIZE = 50;

/** The prompt a Direct provider gets: complete the code at the cursor,
 * nothing else. */
export const AUTOCOMPLETE_SYSTEM_PROMPT =
  "You are a code completion engine. Reply with only the code that continues at the cursor: no explanation, no markdown fences, no restating the code around it. Keep it short — a few lines at most.";

export function completionMessages(request: AutocompleteRequest): DirectChatMessage[] {
  return [
    { role: "system", content: AUTOCOMPLETE_SYSTEM_PROMPT },
    {
      role: "user",
      content: [`Language: ${request.languageId}`, `File: ${request.filePath}`, "<before>", request.prefix, "<cursor>", request.suffix, "<after>"].join("\n"),
    },
  ];
}

/** A Direct provider as a completion provider. The caller picks the small,
 * fast model for the provider; Copilot has no key and never reaches here. */
export function createDirectCompletionProvider(config: DirectConfig): AutocompleteProvider {
  return {
    async complete(request, signal) {
      if (signal.aborted) return null;
      const text = await sendDirectMessage(config, completionMessages(request), { timeoutMs: 15_000 });
      return signal.aborted ? null : text;
    },
  };
}

function capCompletion(text: string): string {
  const lines = text
    .trim()
    .split("\n")
    .slice(0, MAX_COMPLETION_LINES);
  return lines.join("\n").slice(0, MAX_COMPLETION_CHARS).trimEnd() || "";
}

export interface InlineCompletionEngineOptions {
  debounceMs?: number;
  maxPrefixChars?: number;
  maxSuffixChars?: number;
  cacheSize?: number;
}

/** Debounces keystrokes, caches by prefix, caps the context sent, and
 * aborts the in-flight request when the person keeps typing. A null
 * provider means no Direct provider is configured: every request answers
 * "unavailable" without a network call. */
export class InlineCompletionEngine {
  private readonly provider: AutocompleteProvider | null;
  private readonly debounceMs: number;
  private readonly maxPrefixChars: number;
  private readonly maxSuffixChars: number;
  private readonly cacheSize: number;
  private readonly cache = new Map<string, string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inflight: AbortController | undefined;
  private pending: { request: AutocompleteRequest; resolve: (result: AutocompleteResult) => void } | undefined;

  constructor(provider: AutocompleteProvider | null, opts: InlineCompletionEngineOptions = {}) {
    this.provider = provider;
    this.debounceMs = opts.debounceMs ?? AUTOCOMPLETE_DEBOUNCE_MS;
    this.maxPrefixChars = opts.maxPrefixChars ?? MAX_AUTOCOMPLETE_PREFIX_CHARS;
    this.maxSuffixChars = opts.maxSuffixChars ?? MAX_AUTOCOMPLETE_SUFFIX_CHARS;
    this.cacheSize = opts.cacheSize ?? AUTOCOMPLETE_CACHE_SIZE;
  }

  requestCompletion(request: AutocompleteRequest): Promise<AutocompleteResult> {
    if (!this.provider) {
      return Promise.resolve({
        status: "unavailable",
        reason: "Inline autocomplete needs a Direct provider with a key — set one up in Direct chat first, then turn autocomplete on.",
      });
    }
    const capped: AutocompleteRequest = {
      prefix: request.prefix.slice(-this.maxPrefixChars),
      suffix: request.suffix.slice(0, this.maxSuffixChars),
      filePath: request.filePath,
      languageId: request.languageId,
    };
    const key = `${capped.filePath}\n${capped.prefix}`;
    const cached = this.cache.get(key);
    if (cached !== undefined) return Promise.resolve({ status: "ok", text: cached });
    return new Promise<AutocompleteResult>((resolve) => {
      if (this.pending) this.pending.resolve({ status: "empty" });
      if (this.timer !== undefined) clearTimeout(this.timer);
      this.abortInflight();
      this.pending = { request: capped, resolve };
      this.timer = setTimeout(() => void this.runPending(), this.debounceMs);
    });
  }

  /** Stops any pending or in-flight completion. The host calls this when
   * the document changes under a shown completion. */
  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.pending) this.pending.resolve({ status: "empty" });
    this.pending = undefined;
    this.abortInflight();
  }

  private abortInflight(): void {
    this.inflight?.abort();
    this.inflight = undefined;
  }

  private async runPending(): Promise<void> {
    const pending = this.pending;
    this.pending = undefined;
    this.timer = undefined;
    if (!pending || !this.provider) {
      pending?.resolve({ status: "empty" });
      return;
    }
    const abort = new AbortController();
    this.inflight = abort;
    let text: string | null;
    try {
      text = await this.provider.complete(pending.request, abort.signal);
    } catch {
      if (this.inflight === abort) this.inflight = undefined;
      pending.resolve(
        abort.signal.aborted
          ? { status: "empty" }
          : { status: "unavailable", reason: "The completion provider did not answer. Check the Direct provider key and try again." },
      );
      return;
    }
    if (this.inflight === abort) this.inflight = undefined;
    if (abort.signal.aborted || text === null) {
      pending.resolve({ status: "empty" });
      return;
    }
    const capped = capCompletion(text);
    if (!capped) {
      pending.resolve({ status: "empty" });
      return;
    }
    const key = `${pending.request.filePath}\n${pending.request.prefix}`;
    this.cache.set(key, capped);
    while (this.cache.size > this.cacheSize) {
      const oldest = this.cache.keys().next();
      if (oldest.done) break;
      this.cache.delete(oldest.value);
    }
    pending.resolve({ status: "ok", text: capped });
  }
}
