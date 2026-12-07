// A turn's tools, trimmed to fit the model's limit, keep the ones the turn's message is about.
// The ranker is the one the tool directory already uses for its search (mcp-directory.ts): a
// deterministic local BM25 over name, description and schema — no model call, no key, no download.
import { bm25Ranker, type CatalogTool } from "./mcp-directory.ts";

/** The most of a turn's message the ranker reads: the ToolDirectory caps a search query the same way. */
export const TOOL_SEARCH_QUERY_CHARS = 1000;

/** Tools of one server ranked by how well they match `query`, best first; only tools that match. */
export async function rankTools<T extends CatalogTool>(query: string, tools: readonly T[]): Promise<T[]> {
  const trimmed = query.trim().slice(0, TOOL_SEARCH_QUERY_CHARS);
  if (!trimmed || !tools.length) return [];
  const ranked = await bm25Ranker(trimmed, tools, tools.length);
  const input = new Set<unknown>(tools);
  return ranked.filter((tool): tool is T => input.has(tool));
}

/** `entries` capped to `limit`, most relevant first, the rest in catalog order. Without a limit, or
 * when nothing ranks, this is the catalog order the turn listed before. */
export function capRankedTools<E extends { tool: CatalogTool }>(
  entries: readonly E[],
  ranked: readonly CatalogTool[],
  limit: number | undefined,
): E[] {
  if (limit === undefined || entries.length <= limit) return [...entries];
  const byTool = new Map<unknown, E>(entries.map((entry) => [entry.tool, entry]));
  const kept: E[] = [];
  const seen = new Set<E>();
  for (const tool of ranked) {
    if (kept.length >= limit) break;
    const entry = byTool.get(tool);
    if (entry && !seen.has(entry)) {
      kept.push(entry);
      seen.add(entry);
    }
  }
  for (const entry of entries) {
    if (kept.length >= limit) break;
    if (!seen.has(entry)) {
      kept.push(entry);
      seen.add(entry);
    }
  }
  return kept;
}
