import type { DataLabel, ScopeManifest } from "./types.ts";

/** Basenames and path fragments that are confidential unless a manifest says otherwise. */
const CONFIDENTIAL_PATTERNS = [
  ".env",
  ".pem",
  ".key",
  ".netrc",
  "credentials",
  "secret",
  "password",
  "passwd",
  "token",
  "id_rsa",
  "id_ed25519",
  ".ssh/",
  ".aws/",
  ".gnupg/",
  ".kube/",
];

const PATH_KEY = /(path|file|target|dir|filename|filepath)$/i;

function looksLikePath(value: string): boolean {
  if (value.length > 1024) return false;
  return value.startsWith("/") || value.startsWith("~/") || /^[A-Za-z]:\\/.test(value)
    || (value.includes("/") && /\.[A-Za-z0-9]{1,10}$/.test(value));
}

/** File paths a tool call touches, drawn from path-named arguments and path-shaped strings. */
export function extractPaths(args: unknown): string[] {
  const found: string[] = [];
  const visit = (value: unknown, key?: string): void => {
    if (typeof value === "string") {
      if ((key && PATH_KEY.test(key)) || looksLikePath(value)) found.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value && typeof value === "object") {
      for (const [entryKey, entry] of Object.entries(value as Record<string, unknown>)) visit(entry, entryKey);
    }
  };
  visit(args);
  return [...new Set(found)];
}

function labelOfPath(path: string, labels: Record<string, DataLabel> | undefined): DataLabel | undefined {
  const lower = path.toLowerCase();
  if (labels) {
    for (const [pattern, label] of Object.entries(labels)) {
      if (pattern && lower.includes(pattern.toLowerCase())) return label;
    }
  }
  if (CONFIDENTIAL_PATTERNS.some((pattern) => lower.includes(pattern))) return "confidential";
  return undefined;
}

/** Whether any path the call touches is labelled confidential, by manifest or by built-in pattern. */
export function touchesConfidential(args: unknown, manifest: ScopeManifest | undefined): boolean {
  return extractPaths(args).some((path) => labelOfPath(path, manifest?.labels) === "confidential");
}
