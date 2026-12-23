// config.json, read the way settings-file.ts does (a leading byte-order mark is stripped; an array is not a settings
// file). Shared by the checks that read settings, so each maps the same read to its own verdict.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export type ConfigFile =
  | { state: "missing" }
  | { state: "unreadable" }
  | { state: "invalid" }
  | { state: "ok"; config: Record<string, unknown> };

export function readConfig(dataDir: string): ConfigFile {
  let text: string;
  try {
    text = readFileSync(join(dataDir, "config.json"), "utf8");
  } catch (error) {
    return { state: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unreadable" };
  }
  try {
    const parsed: unknown = JSON.parse(text.replace(/^﻿/, ""));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return { state: "ok", config: parsed as Record<string, unknown> };
  } catch {}
  return { state: "invalid" };
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}
