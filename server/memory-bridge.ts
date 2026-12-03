// Memory Bridge: read-only, permission-aware search and reading over a
// team's shared Markdown notes — a folder of agent memory the operator
// approves explicitly. Read-only is the point: nothing here writes to the
// folder, and nothing is read by default — a folder is readable only after
// the operator approves it, and only inside that folder. Reads are guarded
// against path traversal and symlink escape, Markdown only, size-capped, and
// result-capped; the bridge keeps no index and writes no cache.
import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

/** A note larger than this is refused, not read partway. */
export const MEMORY_BRIDGE_FILE_MAX_BYTES = 1_048_576;
/** A search returns at most this many matches. */
export const MEMORY_BRIDGE_SEARCH_MAX = 50;

export interface MemoryBridgeFolder {
  id: string;
  path: string;
  approvedAt: number;
}

export interface MemoryBridgeMatch {
  file: string;
  line: number;
  snippet: string;
}

export interface MemoryBridge {
  /** Approves a folder for reading. Returns null when it is not a readable directory. */
  approveFolder(path: string): MemoryBridgeFolder | null;
  revokeFolder(id: string): boolean;
  listFolders(): MemoryBridgeFolder[];
  isApproved(id: string): boolean;
  search(folderId: string, query: string): MemoryBridgeMatch[];
  read(folderId: string, relativePath: string): string | null;
}

export interface MemoryBridgeOptions {
  now?: () => number;
}

function isInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !rel.startsWith(".."));
}

function listMarkdownFiles(root: string, dir: string, out: string[]): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      listMarkdownFiles(root, full, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      out.push(full);
    }
  }
}

export function createMemoryBridge(options: MemoryBridgeOptions = {}): MemoryBridge {
  const now = options.now ?? Date.now;
  const folders = new Map<string, MemoryBridgeFolder>();

  function resolveApproved(folderId: string): MemoryBridgeFolder | null {
    return folders.get(folderId) ?? null;
  }

  function resolveInside(folder: MemoryBridgeFolder, relativePath: string): string | null {
    if (typeof relativePath !== "string" || !relativePath || relativePath.startsWith("/") || /^[a-zA-Z]:/.test(relativePath)) return null;
    const root = realpathSync(folder.path);
    const candidate = resolve(root, relativePath);
    if (!isInside(root, candidate)) return null;
    let real: string;
    try {
      real = realpathSync(candidate);
    } catch {
      return null;
    }
    if (!isInside(root, real)) return null;
    return real;
  }

  return {
    approveFolder(path) {
      if (typeof path !== "string" || !path) return null;
      let real: string;
      try {
        real = realpathSync(path);
        if (!statSync(real).isDirectory()) return null;
      } catch {
        return null;
      }
      const folder: MemoryBridgeFolder = { id: randomUUID(), path: real, approvedAt: now() };
      folders.set(folder.id, folder);
      return folder;
    },
    revokeFolder(id) {
      return folders.delete(id);
    },
    listFolders: () => [...folders.values()],
    isApproved: (id) => folders.has(id),
    search(folderId, query) {
      const folder = resolveApproved(folderId);
      if (!folder) return [];
      const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return [];
      const root = realpathSync(folder.path);
      const files: string[] = [];
      listMarkdownFiles(root, root, files);
      const matches: MemoryBridgeMatch[] = [];
      for (const file of files.sort()) {
        let real: string;
        try {
          real = realpathSync(file);
        } catch {
          continue;
        }
        if (!isInside(root, real)) continue;
        let content: string;
        try {
          if (statSync(real).size > MEMORY_BRIDGE_FILE_MAX_BYTES) continue;
          content = readFileSync(real, "utf8");
        } catch {
          continue;
        }
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i]!;
          const lower = line.toLowerCase();
          if (!tokens.every((token) => lower.includes(token))) continue;
          matches.push({ file: relative(root, real), line: i + 1, snippet: line.trim().slice(0, 200) });
          if (matches.length >= MEMORY_BRIDGE_SEARCH_MAX) return matches;
        }
      }
      return matches;
    },
    read(folderId, relativePath) {
      const folder = resolveApproved(folderId);
      if (!folder) return null;
      const real = resolveInside(folder, relativePath);
      if (!real) return null;
      if (!real.toLowerCase().endsWith(".md")) return null;
      try {
        if (!lstatSync(real).isFile()) return null;
        if (statSync(real).size > MEMORY_BRIDGE_FILE_MAX_BYTES) return null;
        return readFileSync(real, "utf8");
      } catch {
        return null;
      }
    },
  };
}
