// Local, dependency-free extractive compression for oversized agents-tool results.
// The preview keeps the head, adds the highest-fact lines from the rest in their
// original order, and the tail, all inside the same preview budget; the whole result
// stays saved behind tool_result_read, which also takes a search query. No model call
// runs, no proxy is needed, and the same input always compresses to the same output.
import { estimateTokens } from "./token-estimate/estimate.ts";

/** A result this long earns compression; below it the text passes through untouched. */
export const TOOL_COMPRESSION_MIN_CHARS = 24_000;
/** The whole preview the model reads first, head + facts + tail. */
export const TOOL_COMPRESSION_PREVIEW_CHARS = 16_000;
export const TOOL_COMPRESSION_HEAD_CHARS = 8_000;
export const TOOL_COMPRESSION_FACT_CHARS = 5_500;
export const TOOL_COMPRESSION_TAIL_CHARS = 1_500;
/** Scoring walks at most this many lines. */
export const TOOL_COMPRESSION_MAX_LINES = 100_000;
/** A search query is one short phrase, not a document. */
export const TOOL_RESULT_SEARCH_MAX_QUERY_CHARS = 200;
/** Matches shown per search; the total is always reported. */
export const TOOL_RESULT_SEARCH_MAX_MATCHES = 20;

export function toolCompressionEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.SANREMES_TOOL_COMPRESSION;
  if (value === undefined) return true;
  return value !== "0" && value.toLowerCase() !== "false";
}

export interface ToolResultCompression {
  /** The preview text the model reads first. */
  text: string;
  compressed: boolean;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  /** Characters of the saved text the head covers: paging resumes here. */
  headChars: number;
  factLines: number;
  totalLines: number;
}

const cutSurrogateTail = (text: string): string => {
  const last = text.charCodeAt(text.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text;
};

const ERROR_WORDS = /\b(error|failed|failure|exception|traceback|timeout|timed out|denied|refused|crash|panic|fatal|invalid|missing|not found|unable|cannot|rejected)\b/i;
const TOTALS = /\b\d[\d,]*\s+(passed|failed|skipped|warnings?|errors?|tests?)\b/i;
const TOTAL_WORD = /\btotal\b/i;
const IDENTIFIER = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b[0-9a-f]{16,}\b|https?:\/\/\S+|\b[\w./-]+\.(ts|tsx|js|jsx|py|json|md|log|txt|yaml|yml|html|css)\b/i;
const AMOUNT = /\$[\d,]+(\.\d+)?|\b\d[\d,]*(\.\d+)?\s*(%|ms|mb|gb|kb|seconds?|minutes?)\b/i;
const BIG_NUMBER = /\b\d[\d,]{3,}\b/;
const KEY_VALUE = /^\s*["']?[\w .-]{1,40}["']?\s*[:=]\s*\S/;
const HEADING = /^#{1,4}\s+\S|^[A-Z][A-Z0-9][A-Z0-9 -]{3,}$/;

function scoreLine(line: string): number {
  const trimmed = line.trim();
  if (!trimmed) return 0;
  if (line.length > 500) return -4;
  let score = 0;
  if (ERROR_WORDS.test(line)) score += 8;
  if (TOTALS.test(line) || TOTAL_WORD.test(line)) score += 6;
  if (IDENTIFIER.test(line)) score += 5;
  if (AMOUNT.test(line) || BIG_NUMBER.test(line)) score += 4;
  if (KEY_VALUE.test(line)) score += 3;
  if (HEADING.test(trimmed)) score += 4;
  return score;
}

export function compressToolResult(text: string, options?: { enabled?: boolean }): ToolResultCompression {
  const tokensBefore = estimateTokens(text);
  const passthrough = (compressed: boolean, headChars: number, factLines: number, totalLines: number): ToolResultCompression =>
    ({ text, compressed, tokensBefore, tokensAfter: tokensBefore, tokensSaved: 0, headChars, factLines, totalLines });
  if (options?.enabled === false || text.length < TOOL_COMPRESSION_MIN_CHARS) return passthrough(false, 0, 0, 0);
  const lines = text.split("\n");
  const totalLines = lines.length;
  if (totalLines < 3) {
    const head = cutSurrogateTail(text.slice(0, TOOL_COMPRESSION_PREVIEW_CHARS));
    return { text: head, compressed: false, tokensBefore, tokensAfter: estimateTokens(head), tokensSaved: 0, headChars: head.length, factLines: 0, totalLines };
  }
  const headEnd = text.indexOf("\n", TOOL_COMPRESSION_HEAD_CHARS);
  const headText = cutSurrogateTail(headEnd === -1 ? text.slice(0, TOOL_COMPRESSION_HEAD_CHARS) : text.slice(0, headEnd));
  const headChars = headText.length;
  const headLines = headText.split("\n").length;
  const tailStart = text.lastIndexOf("\n", text.length - TOOL_COMPRESSION_TAIL_CHARS - 1);
  const tailText = tailStart === -1 ? "" : text.slice(tailStart + 1);
  const tailLines = tailText ? tailText.split("\n").length : 0;
  const middleStart = headLines;
  const middleEnd = Math.max(middleStart, totalLines - tailLines);
  const scored: Array<{ index: number; score: number; length: number }> = [];
  const scanEnd = Math.min(middleEnd, middleStart + TOOL_COMPRESSION_MAX_LINES);
  for (let index = middleStart; index < scanEnd; index++) {
    const line = lines[index]!;
    const score = scoreLine(line);
    if (score > 0) scored.push({ index, score, length: line.length });
  }
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const seen = new Set<string>();
  const picked: Array<{ index: number; line: string }> = [];
  let factBudget = TOOL_COMPRESSION_FACT_CHARS;
  for (const candidate of scored) {
    const line = lines[candidate.index]!;
    const key = line.trim();
    if (seen.has(key)) continue;
    if (line.length + 1 > factBudget) continue;
    seen.add(key);
    picked.push({ index: candidate.index, line });
    factBudget -= line.length + 1;
    if (picked.length >= 200) break;
  }
  picked.sort((a, b) => a.index - b.index);
  const parts = [headText];
  if (picked.length) {
    parts.push(`[Key facts from the rest of this result — ${picked.length} of ${totalLines} lines:]`, picked.map((entry) => entry.line).join("\n"));
  }
  if (tailText) parts.push("[Last lines:]", tailText);
  const preview = parts.join("\n");
  const tokensAfter = estimateTokens(preview);
  return { text: preview, compressed: true, tokensBefore, tokensAfter, tokensSaved: Math.max(0, tokensBefore - tokensAfter), headChars, factLines: picked.length, totalLines };
}

export interface ToolResultSearchMatch {
  /** 1-based line number in the saved result. */
  line: number;
  text: string;
  before?: string;
  after?: string;
}

export interface ToolResultSearch {
  matches: ToolResultSearchMatch[];
  totalMatches: number;
  shown: number;
}

export function searchToolResult(text: string, query: string): ToolResultSearch {
  const needle = query.trim().toLowerCase();
  if (!needle || needle.length > TOOL_RESULT_SEARCH_MAX_QUERY_CHARS) return { matches: [], totalMatches: 0, shown: 0 };
  const lines = text.split("\n");
  const hits: number[] = [];
  const scanEnd = Math.min(lines.length, TOOL_COMPRESSION_MAX_LINES);
  for (let index = 0; index < scanEnd; index++) {
    if (lines[index]!.toLowerCase().includes(needle)) hits.push(index);
  }
  const shown = hits.slice(0, TOOL_RESULT_SEARCH_MAX_MATCHES).map((index) => {
    const match: ToolResultSearchMatch = { line: index + 1, text: lines[index]! };
    if (index > 0 && lines[index - 1]!.trim()) match.before = lines[index - 1]!;
    if (index + 1 < lines.length && lines[index + 1]!.trim()) match.after = lines[index + 1]!;
    return match;
  });
  return { matches: shown, totalMatches: hits.length, shown: shown.length };
}
