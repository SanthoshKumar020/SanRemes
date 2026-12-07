import { DEFAULT_RECALL_TOKEN_BUDGET } from "./config.ts";
import { chunkDocument, type RagChunk, type RagChunkInput } from "./rag-chunk.ts";
import { rankRagChunks, type RagRankedChunk } from "./rag-rank.ts";
import { collectRagDocuments, type RagSourceReaders } from "./rag-sources.ts";
import { recallQuery, renderRecall, type RecallPassage, type RecallResult } from "./recall.ts";

/** Retrieval over the bot's own local content: chunk the collected documents,
 * rank the chunks with BM25 + recency + importance, and render the winners
 * inside the same token budget automatic recall uses, with the same numbered
 * citations. Local-only and free: no embedding model, no vector store, no
 * network. The turn path is not wired here: server/index.ts is ratchet-capped,
 * so the one-line patch lives in docs/rag.md. */

export const RAG_MAX_HITS = 8;
export const RAG_MAX_CHARS = 6_000;

export interface RagIndex {
  chunks: RagChunk[];
}

export function createRagIndex(documents: readonly RagChunkInput[]): RagIndex {
  return { chunks: documents.flatMap((doc) => chunkDocument(doc)) };
}

export function searchRagIndex(index: RagIndex, query: string, opts: { limit?: number; now?: number } = {}): RagRankedChunk[] {
  return rankRagChunks(index.chunks, query, opts).slice(0, opts.limit ?? RAG_MAX_HITS);
}

export interface RagSearchOptions {
  limit?: number;
  now?: number;
  readers?: RagSourceReaders;
}

/** Ranked chunks for one bot and query, as recall passages: the label names
 * the source file and section, so a citation points at the note it came from. */
export function ragPassages(botId: string, query: string, opts: RagSearchOptions = {}): RecallPassage[] {
  if (!recallQuery(query)) return [];
  const index = createRagIndex(collectRagDocuments(botId, opts.readers));
  return searchRagIndex(index, query, opts).map((hit) => ({
    source: "memory" as const,
    label: hit.heading ? `${hit.source} — ${hit.heading}` : hit.source,
    ...(hit.at !== undefined ? { at: hit.at } : {}),
    snippet: hit.text,
  }));
}

/** The RAG block for a turn's message, rendered inside the recall token
 * budget. Null when the message is too short to search or nothing matches. */
export function buildRagContext(
  botId: string,
  message: string,
  opts: { tokenBudget?: number; limit?: number; now?: number; readers?: RagSourceReaders } = {},
): RecallResult | null {
  const passages = ragPassages(botId, message, opts);
  if (!passages.length) return null;
  return renderRecall(passages, { maxChars: RAG_MAX_CHARS, maxTokens: opts.tokenBudget ?? DEFAULT_RECALL_TOKEN_BUDGET });
}
