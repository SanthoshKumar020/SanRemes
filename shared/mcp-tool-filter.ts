/** Which of a server's tools a bot may see: an include list of exact tool names, and an exclude list of globs. */
export interface McpToolFilter {
  include?: string[];
  exclude?: string[];
}

export const MCP_TOOL_FILTER_MAX_ENTRIES = 256;

const MCP_TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const MCP_TOOL_GLOB = /^[A-Za-z0-9_.*?-]{1,128}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** An include entry names one tool exactly; an exclude entry may use `*` for any run of characters and `?` for one. */
export function isMcpToolName(value: unknown): value is string {
  return typeof value === "string" && MCP_TOOL_NAME.test(value);
}

export function isMcpToolGlob(value: unknown): value is string {
  return typeof value === "string" && MCP_TOOL_GLOB.test(value) && (value.includes("*") || value.includes("?") || MCP_TOOL_NAME.test(value));
}

/** A glob as a full-string match: `*` matches any run of characters, `?` matches one character. */
export function mcpToolGlobRegExp(glob: string): RegExp {
  const body = [...glob].map((char) => char === "*" ? ".*" : char === "?" ? "." : char.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&")).join("");
  return new RegExp(`^${body}$`);
}

export function mcpToolGlobMatches(glob: string, name: string): boolean {
  return mcpToolGlobRegExp(glob).test(name);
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

/** Whether this tool reaches the model: an include list admits only its names, an empty one admits none; an exclude pattern refuses its matches. */
export function mcpToolAllowed(filter: McpToolFilter | undefined, name: string): boolean {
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
