import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "../atomic.ts";
import { DATA_DIR } from "../config.ts";
import { defaultManifest, denyAllManifest, normalizeManifest } from "./manifest.ts";
import type { ScopeManifest } from "./types.ts";

const SCOPES_DIR = "governance";
const SCOPES_FILE = "scopes.json";

interface CachedScopes {
  mtimeMs: number;
  manifests: Map<string, ScopeManifest>;
  unreadable: boolean;
}

const cache = new Map<string, CachedScopes>();
const unreadableLogged = new Set<string>();

function scopesPath(dataDir: string): string {
  return join(dataDir, SCOPES_DIR, SCOPES_FILE);
}

function loadFromDisk(dataDir: string): CachedScopes {
  const path = scopesPath(dataDir);
  let mtimeMs = 0;
  try {
    mtimeMs = statSync(path).mtimeMs;
  } catch {
    return { mtimeMs: 0, manifests: new Map(), unreadable: false };
  }
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    const manifests = new Map<string, ScopeManifest>();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [botId, value] of Object.entries(parsed as Record<string, unknown>)) {
        const manifest = normalizeManifest(value, botId);
        if (manifest) manifests.set(botId, manifest);
      }
    }
    return { mtimeMs, manifests, unreadable: false };
  } catch {
    if (!unreadableLogged.has(dataDir)) {
      unreadableLogged.add(dataDir);
      console.error("[governance] stored scope manifests could not be read; every class denies until the file is fixed");
    }
    return { mtimeMs, manifests: new Map(), unreadable: true };
  }
}

function cached(dataDir: string): CachedScopes {
  const path = scopesPath(dataDir);
  let mtimeMs = 0;
  try {
    mtimeMs = statSync(path).mtimeMs;
  } catch {
    mtimeMs = 0;
  }
  const held = cache.get(dataDir);
  if (held && held.mtimeMs === mtimeMs) return held;
  const fresh = loadFromDisk(dataDir);
  cache.set(dataDir, fresh);
  return fresh;
}

/** The effective manifest for a bot: its stored one, or the defaults when it has none. */
export function getManifest(botId: string, dataDir: string = DATA_DIR): ScopeManifest {
  if (!botId) return denyAllManifest("");
  const held = cached(dataDir);
  if (held.unreadable) return denyAllManifest(botId);
  return held.manifests.get(botId) ?? defaultManifest(botId);
}

/** Stores a manifest (already normalised) and returns it, or null when the save failed. */
export function saveManifest(manifest: ScopeManifest, dataDir: string = DATA_DIR): ScopeManifest | null {
  const held = cached(dataDir);
  const next = new Map(held.manifests);
  next.set(manifest.botId, manifest);
  const path = scopesPath(dataDir);
  try {
    mkdirSync(join(dataDir, SCOPES_DIR), { recursive: true, mode: 0o700 });
    writeFileAtomic(path, JSON.stringify(Object.fromEntries(next), null, 2), { mode: 0o600 });
  } catch {
    return null;
  }
  try {
    cache.set(dataDir, { mtimeMs: statSync(path).mtimeMs, manifests: next, unreadable: false });
  } catch {
    cache.delete(dataDir);
  }
  return manifest;
}

export function scopesFileExists(dataDir: string = DATA_DIR): boolean {
  return existsSync(scopesPath(dataDir));
}
