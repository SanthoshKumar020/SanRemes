// Per-tool filtering for the MCP server and the Connectors picker: which tools
// an external client may see. A glob list narrows the surface; a name shaped
// like a secret, an approval grant or deletion can never be exposed, whatever a
// filter asks for.
export interface McpToolFilter {
  /** Glob patterns a tool name must match to be exposed; empty means all. */
  include?: readonly string[];
  /** Glob patterns that hide a tool, applied after include. */
  exclude?: readonly string[];
}

const GLOB_SPECIALS = /[.+^${}()|[\]\\]/g;

/** A glob where `*` matches any run of characters and `?` matches one. */
export function matchesToolGlob(pattern: string, name: string): boolean {
  const source = pattern.replace(GLOB_SPECIALS, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${source}$`).test(name);
}

/** Tool-name shapes that are never exposed over MCP, even when a filter asks for them. */
export const DENIED_MCP_TOOL_GLOBS: readonly string[] = [
  "*secret*",
  "*credential*",
  "*token*",
  "*password*",
  "*api_key*",
  "*apikey*",
  "*private_key*",
  "*approval*",
  "*approve*",
  "*grant*",
  "*delete*",
];

export function isMcpToolDenied(name: string): boolean {
  return DENIED_MCP_TOOL_GLOBS.some((pattern) => matchesToolGlob(pattern, name));
}

export interface FilteredMcpTools {
  allowed: string[];
  excluded: string[];
}

/** The deny list first, then include, then exclude; input order is kept. */
export function applyMcpToolFilter(names: readonly string[], filter: McpToolFilter): FilteredMcpTools {
  const allowed: string[] = [];
  const excluded: string[] = [];
  const include = filter.include ?? [];
  const exclude = filter.exclude ?? [];
  for (const name of new Set(names)) {
    const hidden = isMcpToolDenied(name) ||
      (include.length > 0 && !include.some((pattern) => matchesToolGlob(pattern, name))) ||
      exclude.some((pattern) => matchesToolGlob(pattern, name));
    (hidden ? excluded : allowed).push(name);
  }
  return { allowed, excluded };
}

function splitEnvList(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  return raw.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
}

/** The filter from the MCP server's environment: SANREMES_MCP_TOOLS narrows to a
 * comma list of names or globs, SANREMES_MCP_EXCLUDE hides a comma list. */
export function parseMcpToolFilterEnv(env: Record<string, string | undefined>): McpToolFilter {
  return { include: splitEnvList(env.SANREMES_MCP_TOOLS), exclude: splitEnvList(env.SANREMES_MCP_EXCLUDE) };
}

export function describeMcpToolFilter(total: number, excluded: readonly string[]): string {
  const shown = total - excluded.length;
  return excluded.length === 0
    ? `MCP tools: ${shown} of ${total} exposed`
    : `MCP tools: ${shown} of ${total} exposed (excluded: ${excluded.join(", ")})`;
}
