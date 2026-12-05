// One tool filter for every MCP surface: the Connectors picker and the MCP
// server share this type and this deny list, but they read a filter
// differently, because their filters come from different places. A filter a
// user saved in the picker names tools exactly: a present include list admits
// only its names, and an empty one admits none. A filter the server reads
// from the environment names globs: an absent or empty include narrows
// nothing. Both readings refuse the never-expose list below, whatever a
// filter asks for.

export interface McpToolFilter {
  /** Exact tool names (picker) or globs (server env); empty means all for the server, none for the picker. */
  include?: readonly string[];
  /** Glob patterns that hide a tool, applied after include. */
  exclude?: readonly string[];
}

export const MCP_TOOL_FILTER_MAX_ENTRIES = 256;

const MCP_TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const MCP_TOOL_GLOB = /^[A-Za-z0-9_.*?-]{1,128}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** A glob as a full-string match: `*` matches any run of characters, `?` matches one character. */
export function mcpToolGlobRegExp(glob: string): RegExp {
  const body = [...glob].map((char) => char === "*" ? ".*" : char === "?" ? "." : char.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&")).join("");
  return new RegExp(`^${body}$`);
}

export function mcpToolGlobMatches(glob: string, name: string): boolean {
  return mcpToolGlobRegExp(glob).test(name);
}

/** A glob where `*` matches any run of characters and `?` matches one. */
export function matchesToolGlob(pattern: string, name: string): boolean {
  return mcpToolGlobMatches(pattern, name);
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

/** An include entry names one tool exactly; an exclude entry may use `*` for any run of characters and `?` for one. */
export function isMcpToolName(value: unknown): value is string {
  return typeof value === "string" && MCP_TOOL_NAME.test(value);
}

export function isMcpToolGlob(value: unknown): value is string {
  return typeof value === "string" && MCP_TOOL_GLOB.test(value) && (value.includes("*") || value.includes("?") || MCP_TOOL_NAME.test(value));
}

type ParsedMcpToolFilter = { ok: true; filter: McpToolFilter } | { ok: false; error: string };

function parseList(value: unknown, check: (entry: unknown) => boolean, label: string): { ok: true; list: string[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length > MCP_TOOL_FILTER_MAX_ENTRIES) return { ok: false, error: `The ${label} list must have at most ${MCP_TOOL_FILTER_MAX_ENTRIES} entries.` };
  if (!value.every(check)) return { ok: false, error: `The ${label} list must contain only valid tool ${label === "include" ? "names" : "patterns"}.` };
  return { ok: true, list: [...new Set(value as string[])] };
}

/** Undefined means no filter. A present invalid value never does. */
export function parseMcpToolFilter(value: unknown): ParsedMcpToolFilter {
  if (value === undefined) return { ok: true, filter: {} };
  if (!isPlainObject(value)) return { ok: false, error: "The tool filter must be an object with include and exclude lists." };
  for (const key of Reflect.ownKeys(value)) {
    if (key !== "include" && key !== "exclude") return { ok: false, error: "The tool filter must contain only include and exclude lists." };
  }
  const filter: McpToolFilter = {};
  if (value.include !== undefined) {
    const parsed = parseList(value.include, isMcpToolName, "include");
    if (!parsed.ok) return parsed;
    filter.include = parsed.list;
  }
  if (value.exclude !== undefined) {
    const parsed = parseList(value.exclude, isMcpToolGlob, "exclude");
    if (!parsed.ok) return parsed;
    filter.exclude = parsed.list;
  }
  return { ok: true, filter };
}

/** Whether this tool reaches the model: a denied name never does; an include list admits only its exact names, an empty one admits none; an exclude pattern refuses its matches. */
export function mcpToolAllowed(filter: McpToolFilter | undefined, name: string): boolean {
  if (isMcpToolDenied(name)) return false;
  if (filter === undefined) return true;
  if (filter.include !== undefined && !filter.include.includes(name)) return false;
  if (filter.exclude !== undefined && filter.exclude.some((glob) => mcpToolGlobMatches(glob, name))) return false;
  return true;
}

/** A server spec's tool filter, if it carries a valid one; anything else reads as no filter, never a throw. */
export function mcpToolFilterOf(value: unknown): McpToolFilter | undefined {
  if (!isPlainObject(value)) return undefined;
  const parsed = parseMcpToolFilter(value.tools);
  if (!parsed.ok) return undefined;
  return Object.keys(parsed.filter).length ? parsed.filter : undefined;
}

export interface FilteredMcpTools {
  allowed: string[];
  excluded: string[];
}

/** The deny list first, then include globs, then exclude globs; an absent or empty include narrows nothing; input order is kept. */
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
