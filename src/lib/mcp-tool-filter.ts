import { mcpToolAllowed, type McpToolFilter } from "../../shared/mcp-tool-filter.ts";

export type { McpToolFilter };

const GLOB = /^[A-Za-z0-9_.*?-]{1,128}$/;

/** Split "admin_*, debug.?" on commas, spaces or newlines; each entry may use `*` and `?`. */
export function parseExcludeGlobs(text: string): { ok: true; globs: string[] } | { ok: false; error: string } {
  const globs = [...new Set(text.split(/[\s,]+/).map((entry) => entry.trim()).filter(Boolean))];
  const bad = globs.find((entry) => !GLOB.test(entry));
  if (bad !== undefined) return { ok: false, error: bad };
  return { ok: true, globs };
}

/** The filter to save for a ticked selection: the include list in probe order, plus any exclude patterns. All ticked
 * with no patterns clears the filter; none ticked hides every tool. */
export function toolFilterBody(all: readonly string[], selected: ReadonlySet<string>, excludeText: string): { ok: true; tools: McpToolFilter } | { ok: false; error: string } {
  const parsed = parseExcludeGlobs(excludeText);
  if (!parsed.ok) return parsed;
  const include = all.filter((name) => selected.has(name));
  const tools: McpToolFilter = {};
  if (include.length < all.length) tools.include = include;
  if (parsed.globs.length) tools.exclude = parsed.globs;
  return { ok: true, tools };
}

/** The names a saved filter leaves visible, in probe order. */
export function visibleToolNames(all: readonly string[], filter: McpToolFilter | undefined): string[] {
  return all.filter((name) => mcpToolAllowed(filter, name));
}
