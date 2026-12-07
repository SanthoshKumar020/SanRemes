/** A fast file and symbol index over the workspace, with no embeddings and no
 * network: file paths plus the symbols a regex can read out of file contents.
 * The host supplies the files (workspace findFiles plus file reads) and
 * re-feeds a file on save; this module only builds, updates and queries the
 * index. Embeddings are a recorded gap, not built here: they need a model and
 * a vector store, and neither exists in this extension with zero new
 * dependencies. */

export interface IndexedFile {
  path: string;
  content: string;
}

export type SymbolKind = "function" | "class" | "interface" | "type" | "enum" | "const" | "variable";

export interface CodeSymbol {
  name: string;
  kind: SymbolKind;
  path: string;
  line: number;
  exported: boolean;
}

export interface CodeIndex {
  files: Map<string, CodeSymbol[]>;
  updatedAt: number;
}

export interface IndexHit {
  symbol: string;
  kind: SymbolKind;
  path: string;
  line: number;
  exported: boolean;
  /** 3: exact name, 2: name starts with the query, 1: name or path contains it. */
  score: number;
}

/** Files past this are skipped, not read: the index stays fast by not indexing
 * what a person would never search by name. */
export const MAX_INDEXED_FILES = 5_000;
export const MAX_INDEXED_FILE_BYTES = 512 * 1024;
export const INDEXED_EXTENSIONS: ReadonlySet<string> = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".py", ".go", ".rs", ".java", ".rb", ".php", ".cs", ".md",
]);

const TS_PATTERNS: Array<{ pattern: RegExp; kind: SymbolKind }> = [
  { pattern: /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/, kind: "function" },
  { pattern: /^export\s+(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, kind: "class" },
  { pattern: /^class\s+([A-Za-z_$][\w$]*)/, kind: "class" },
  { pattern: /^export\s+interface\s+([A-Za-z_$][\w$]*)/, kind: "interface" },
  { pattern: /^interface\s+([A-Za-z_$][\w$]*)/, kind: "interface" },
  { pattern: /^export\s+type\s+([A-Za-z_$][\w$]*)/, kind: "type" },
  { pattern: /^type\s+([A-Za-z_$][\w$]*)/, kind: "type" },
  { pattern: /^export\s+(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/, kind: "enum" },
  { pattern: /^export\s+const\s+([A-Za-z_$][\w$]*)\s*=/, kind: "const" },
  { pattern: /^const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/, kind: "function" },
  { pattern: /^const\s+([A-Za-z_$][\w$]*)\s*=/, kind: "const" },
  { pattern: /^export\s+(?:let|var)\s+([A-Za-z_$][\w$]*)/, kind: "variable" },
];

const PY_PATTERNS: Array<{ pattern: RegExp; kind: SymbolKind }> = [
  { pattern: /^class\s+([A-Za-z_][\w]*)/, kind: "class" },
  { pattern: /^(?:async\s+)?def\s+([A-Za-z_][\w]*)/, kind: "function" },
  { pattern: /^([A-Za-z_][\w]*)\s*=\s*(?:lambda|def)\b/, kind: "function" },
  { pattern: /^([A-Z][A-Z0-9_]*)\s*=/, kind: "const" },
];

export function indexablePath(path: string): boolean {
  const dot = path.lastIndexOf(".");
  if (dot === -1) return false;
  return INDEXED_EXTENSIONS.has(path.slice(dot).toLowerCase());
}

export function extractSymbols(path: string, content: string): CodeSymbol[] {
  const isPython = path.endsWith(".py");
  const patterns = isPython ? PY_PATTERNS : TS_PATTERNS;
  const symbols: CodeSymbol[] = [];
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (!line || line.startsWith("//") || line.startsWith("#") || line.startsWith("*")) continue;
    for (const { pattern, kind } of patterns) {
      const match = pattern.exec(line);
      if (!match) continue;
      symbols.push({
        name: match[1]!,
        kind,
        path,
        line: i + 1,
        exported: !isPython && /^\s*export\b/.test(lines[i]!),
      });
      break;
    }
  }
  return symbols;
}

export function buildIndex(files: readonly IndexedFile[], now: number = Date.now()): CodeIndex {
  const index: CodeIndex = { files: new Map(), updatedAt: now };
  for (const file of files.slice(0, MAX_INDEXED_FILES)) {
    if (!indexablePath(file.path)) continue;
    if (Buffer.byteLength(file.content, "utf8") > MAX_INDEXED_FILE_BYTES) continue;
    index.files.set(file.path, extractSymbols(file.path, file.content));
  }
  return index;
}

/** Re-index one file after a save; a file that no longer belongs (too big, or
 * the wrong kind) drops out of the index instead of going stale. */
export function updateFile(index: CodeIndex, path: string, content: string | null): CodeIndex {
  const next: CodeIndex = { files: new Map(index.files), updatedAt: Date.now() };
  if (content === null || !indexablePath(path) || Buffer.byteLength(content, "utf8") > MAX_INDEXED_FILE_BYTES) {
    next.files.delete(path);
    return next;
  }
  next.files.set(path, extractSymbols(path, content));
  return next;
}

export function indexStats(index: CodeIndex): { files: number; symbols: number } {
  let symbols = 0;
  for (const list of index.files.values()) symbols += list.length;
  return { files: index.files.size, symbols };
}

/** Name matches first, then path matches; within a score, exported symbols
 * and shorter names come first. An empty query matches nothing. */
export function queryIndex(index: CodeIndex, query: string, limit = 20): IndexHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: IndexHit[] = [];
  for (const [path, symbols] of index.files) {
    const pathLower = path.toLowerCase();
    for (const symbol of symbols) {
      const nameLower = symbol.name.toLowerCase();
      let score = 0;
      if (nameLower === needle) score = 3;
      else if (nameLower.startsWith(needle)) score = 2;
      else if (nameLower.includes(needle)) score = 1;
      if (score === 0 && pathLower.includes(needle)) score = 1;
      if (score > 0) hits.push({ symbol: symbol.name, kind: symbol.kind, path, line: symbol.line, exported: symbol.exported, score });
    }
    if (symbols.length === 0 && pathLower.includes(needle)) {
      hits.push({ symbol: path.split("/").pop() ?? path, kind: "variable", path, line: 1, exported: false, score: 1 });
    }
  }
  hits.sort((a, b) =>
    b.score - a.score || Number(b.exported) - Number(a.exported) || a.symbol.length - b.symbol.length || a.path.localeCompare(b.path));
  return hits.slice(0, Math.max(0, limit));
}

/** Why full semantic search is not in this pass. */
export const EMBEDDINGS_GAP =
  "No embeddings: semantic search needs an embedding model and a vector store, and this extension has neither with zero new dependencies and no network. The index above is name and substring search only.";
