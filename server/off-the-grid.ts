// Off the grid: one switch that stops every network call that is not the person's own model call — usage analytics,
// engine updates, announcements, the model list and the app's own update checks. Off unless the person turns it on,
// in Settings or with SANREMES_OFF_THE_GRID=1. Model calls, local tools and anything the person asks a bot to fetch
// are untouched: the switch stops the app phoning home, not the person's work.
import { join } from "node:path";

import { readConfigFile } from "./config-backup.ts";
import { DATA_DIR, parseStoredConfig, type AppConfig } from "./config.ts";

/** "1" stops the app's own network calls on this server, whatever the switch says. */
export const OFF_THE_GRID_ENV = "SANREMES_OFF_THE_GRID";

/** True when the switch is on in this config, or the environment says so. */
export function offTheGridEnabled(
  features: AppConfig["features"] | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env[OFF_THE_GRID_ENV] === "1" || features?.offTheGrid === true;
}

/** The switch as the config file on disk has it, for callers with no live config (the announcement and model-manifest
 * stores, the desktop's launch analytics). An unreadable or invalid file reads as off: the switch takes effect once
 * the file is valid again. Never throws. */
export function offTheGridFromDisk(dataDir: string = DATA_DIR, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env[OFF_THE_GRID_ENV] === "1") return true;
  try {
    const read = readConfigFile(join(dataDir, "config.json"));
    if (read.state !== "ok") return false;
    return parseStoredConfig(read.value).features?.offTheGrid === true;
  } catch {
    return false;
  }
}
