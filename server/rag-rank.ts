import type { RagChunk } from "./rag-chunk.ts";
import type { RagSourceKind } from "./rag-sources.ts";

/** Lexical BM25 over chunk text plus recency and source importance, combined
 * multiplicatively: a stale or low-importance chunk can never outrank a fresh,
 * important one on BM25 alone, and a chunk with no lexical match scores zero
 * no matter how new it is. No embeddings, no vector store, no network. */

export const RAG_BM25_K1 = 1.2;
export const RAG_BM25_B = 0.75;
/** Recency half-life: a chunk's recency factor halves every 30 days, from 1.0 toward 0.5, never below it. */
export const RAG_RECENCY_HALF_LIFE_DAYS = 30;
export const RAG_RECENCY_FLOOR = 0.5;
/** A stated fact outranks a procedure, which outranks a memory note, which outranks a past run's record. */
export const RAG_IMPORTANCE: Record<RagSourceKind, number> = {
  note: 1.15,
  skill: 1.1,
  document: 1.05,
  memory: 1.0,
  journal: 0.9,
};

const RAG_STOP_WORDS = new Set(
  "a an and are as at be by did do for from had has have how i in is it its of on or that the this to was we were what when where which who why with you your".split(" "),
);

export function tokenizeRag(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 2 || RAG_STOP_WORDS.has(raw)) continue;
    out.push(raw);
  }
  return out;
}

export function termFrequencies(tokens: readonly string[]): Map<string, number> {
  const freqs = new Map<string, number>();
  for (const token of tokens) freqs.set(token, (freqs.get(token) ?? 0) + 1);
  return freqs;
}

export function bm25TermScore(
  termFreq: number,
  docLength: number,
  avgLength: number,
  docFreq: number,
  docCount: number,
  k1: number = RAG_BM25_K1,
  b: number = RAG_BM25_B,
): number {
  if (termFreq === 0 || docCount === 0) return 0;
  const idf = Math.log(1 + (docCount - docFreq + 0.5) / (docFreq + 0.5));
  const norm = docLength / (avgLength || 1);
  return idf * ((termFreq * (k1 + 1)) / (termFreq + k1 * (1 - b + b * norm)));
}

export function recencyFactor(at: number | undefined, now: number = Date.now()): number {
  if (at === undefined || !Number.isFinite(at)) return 1;
  const ageDays = Math.max(0, (now - at) / 86_400_000);
  return RAG_RECENCY_FLOOR + (1 - RAG_RECENCY_FLOOR) * Math.pow(0.5, ageDays / RAG_RECENCY_HALF_LIFE_DAYS);
}

export interface RagRankedChunk extends RagChunk {
  score: number;
  bm25: number;
}

export function rankRagChunks(chunks: readonly RagChunk[], query: string, opts: { now?: number } = {}): RagRankedChunk[] {
  const terms = [...new Set(tokenizeRag(query))];
  if (!terms.length || !chunks.length) return [];
  const now = opts.now ?? Date.now();
  const tokenized = chunks.map((chunk) => tokenizeRag(chunk.text));
  const docCount = chunks.length;
  const avgLength = tokenized.reduce((sum, tokens) => sum + tokens.length, 0) / docCount;
  const docFreq = new Map<string, number>();
  for (const tokens of tokenized) {
    for (const term of new Set(tokens)) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }
  const seen = new Set<string>();
  const ranked: RagRankedChunk[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const tokens = tokenized[i]!;
    const key = tokens.join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    const freqs = termFrequencies(tokens);
    let bm25 = 0;
    for (const term of terms) {
      bm25 += bm25TermScore(freqs.get(term) ?? 0, tokens.length, avgLength, docFreq.get(term) ?? 0, docCount);
    }
    if (bm25 <= 0) continue;
    const score = bm25 * recencyFactor(chunk.at, now) * (RAG_IMPORTANCE[chunk.kind] ?? 1);
    ranked.push({ ...chunk, score, bm25 });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}
