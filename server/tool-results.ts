// Short-lived overflow for agents tool results: authorize the live turn first; ownership is both bot and conversation.
import { randomUUID } from "node:crypto";
import { redactSecretsInText } from "../shared/redact.ts";
import { compressContextText, type HeadroomCompression } from "./headroom.ts";
import { searchToolResult, type ToolResultSearch } from "./tool-result-compress.ts";

export const TOOL_RESULT_PREVIEW_CHARS = 16_000;
export const TOOL_RESULT_MAX_CHARS = 128 * 1024;
export const TOOL_RESULT_TTL_MS = 60 * 60_000;
const MAX_RESULTS = 128;
const MAX_RESULTS_PER_OWNER = 16;
const MAX_BYTES = 16 * 1024 * 1024;
const MAX_OWNER_BYTES = 2 * 1024 * 1024;

export function toolResultPrefix(text: string, chars: number): string {
  const prefix = text.slice(0, chars);
  const last = prefix.charCodeAt(prefix.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? prefix.slice(0, -1) : prefix;
}

type Owner = { botId: string; threadId: string };
type SavedResult = Owner & { text: string; bytes: number; expiresAt: number; truncated: boolean };

export class ToolResults {
  private readonly results = new Map<string, SavedResult>();
  private readonly now: () => number;
  private readonly onCompressed?: (saving: { botId: string; threadId: string; tokensSaved: number }) => void;

  constructor(now: () => number = Date.now, onCompressed?: (saving: { botId: string; threadId: string; tokensSaved: number }) => void) {
    this.now = now;
    this.onCompressed = onCompressed;
  }

  private expire(): void {
    const now = this.now();
    for (const [id, result] of this.results) {
      if (result.expiresAt <= now) this.results.delete(id);
    }
  }

  save(owner: Owner, text: string, truncated = false) {
    this.expire();
    // Redact before taking the prefix, including a secret crossing its edge.
    const redacted = redactSecretsInText(text);
    const bounded = toolResultPrefix(redacted, TOOL_RESULT_MAX_CHARS);
    const result = { botId: owner.botId, threadId: owner.threadId, text: bounded, bytes: Buffer.byteLength(bounded),
      expiresAt: this.now() + TOOL_RESULT_TTL_MS, truncated: truncated || bounded.length < redacted.length };
    const id = `r-${randomUUID()}`;
    this.results.set(id, result);
    for (const ownOnly of [true, false]) {
      const entries = [...this.results].filter(([, entry]) => !ownOnly ||
        (entry.botId === owner.botId && entry.threadId === owner.threadId));
      let bytes = entries.reduce((sum, [, entry]) => sum + entry.bytes, 0);
      let count = entries.length;
      for (const [oldId, entry] of entries) {
        if (bytes <= (ownOnly ? MAX_OWNER_BYTES : MAX_BYTES) && count <= (ownOnly ? MAX_RESULTS_PER_OWNER : MAX_RESULTS)) break;
        this.results.delete(oldId);
        bytes -= entry.bytes;
        count--;
      }
    }
    return { id, length: bounded.length, truncated: result.truncated, expiresAt: result.expiresAt };
  }

  read(owner: Owner, id: string, offset: number) {
    this.expire();
    const result = this.results.get(id);
    if (!result || result.botId !== owner.botId || result.threadId !== owner.threadId) return null;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > result.text.length) return null;
    // A supplied offset may point to the low half of a surrogate pair.
    const char = result.text.charCodeAt(offset);
    const start = char >= 0xdc00 && char <= 0xdfff ? Math.max(0, offset - 1) : offset;
    const text = toolResultPrefix(result.text.slice(start), TOOL_RESULT_PREVIEW_CHARS);
    return { id, text, offset: start, nextOffset: start + text.length, length: result.text.length,
      truncated: result.truncated, expiresAt: result.expiresAt };
  }

  /** The preview the engine hands to the model, compressed when the proxy answers. The whole result stays saved, so
   * paging still walks the original text: the next offset counts the uncompressed page. */
  async readCompressed(owner: Owner, id: string, offset: number,
    compress: (text: string) => Promise<HeadroomCompression> = compressContextText) {
    const page = this.read(owner, id, offset);
    if (!page) return null;
    const compressed = await compress(page.text);
    if (!compressed.compressed) return page;
    if (compressed.tokensSaved > 0) this.onCompressed?.({ botId: owner.botId, threadId: owner.threadId, tokensSaved: compressed.tokensSaved });
    return { ...page, text: compressed.text };
  }

  /** The saved result's lines matching a query, with line numbers and one line of context each side: the
   * searchable half of the handle. A query that matches nothing still answers, so the model can try other words. */
  search(owner: Owner, id: string, query: string): (ToolResultSearch & { id: string; query: string; length: number; truncated: boolean; expiresAt: number }) | null {
    this.expire();
    const result = this.results.get(id);
    if (!result || result.botId !== owner.botId || result.threadId !== owner.threadId) return null;
    const found = searchToolResult(result.text, query);
    return { id, query: query.trim(), ...found, length: result.text.length, truncated: result.truncated, expiresAt: result.expiresAt };
  }

  async readOrSearch(owner: Owner, id: string, offset: number, query: string,
    compress: (text: string) => Promise<HeadroomCompression> = compressContextText) {
    return query.trim() ? this.search(owner, id, query) : this.readCompressed(owner, id, offset, compress);
  }
}
