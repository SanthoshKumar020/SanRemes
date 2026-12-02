// A workspace root is a write boundary, not a hint: every path a proposal
// names is resolved here, links followed, and refused when it lands outside.
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { isAbsolute, basename, dirname, join, relative, resolve } from "node:path";

export function isWithinRoot(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function real(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** The absolute path a workspace-relative path names, or null when it is not
 * inside the root: an absolute path, a `..` escape, a NUL byte, or a link
 * (the file's own, or any folder above it) that points outside. */
export function resolveWorkspacePath(root: string, rel: string): string | null {
  if (typeof rel !== "string" || rel.includes("\0")) return null;
  if (rel !== "" && (isAbsolute(rel) || rel.split(/[\\/]/).includes(".."))) return null;
  const rootReal = real(root);
  if (!rootReal) return null;
  if (rel === "") return rootReal;
  const candidate = resolve(rootReal, rel);
  if (!isWithinRoot(candidate, rootReal)) return null;
  let cursor = candidate;
  const suffix: string[] = [];
  for (;;) {
    const realCursor = real(cursor);
    if (realCursor !== null) {
      const full = suffix.length ? join(realCursor, ...suffix) : realCursor;
      return isWithinRoot(full, rootReal) ? full : null;
    }
    const parent = dirname(cursor);
    if (parent === cursor) return null;
    suffix.unshift(basename(cursor));
    cursor = parent;
  }
}

/** The SHA-256 of a file's bytes, hex: what a proposal records at review time. */
export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
