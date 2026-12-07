// The desktop app's launch, stage by stage, for usage analytics: the app's pages can count only launches that got as
// far as a page, so main says how far each launch got. It honours the same Usage analytics switch as the pages, and
// sends nothing without a PostHog key of your own (SANREMES_POSTHOG_KEY).
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readLastRunVersion } from "./startup-cache-eviction.mjs";

// No key ships with the app: the launch events go to the PostHog project named by SANREMES_POSTHOG_KEY, if any.
const ENDPOINT = "https://us.i.posthog.com/i/v0/e/";
const SEND_TIMEOUT_MS = 10_000;

export const LAUNCH_STAGES = Object.freeze([
  "started", "server_spawned", "server_ready", "server_failed", "window_shown", "page_load_failed", "page_crashed",
]);
/** Why the server did not start, how the window came up, and Electron's render-process-gone reasons. */
export const LAUNCH_REASONS = Object.freeze([
  "timeout", "exited", "foreign-owner", "stuck-child", "relay",
  "painted", "crashed", "shown", "hidden",
  "abnormal-exit", "integrity-failure", "killed", "launch-failed", "oom",
]);
const OS = { darwin: "Mac OS X", win32: "Windows", linux: "Linux" };

/**
 * Security: main sends only where the pages would: the switch says so (`true`). No choice kept means off, so a fresh
 * install sends nothing. Packaged builds only, never under the smoke tests or CI. Off the grid stops it too.
 */
export function launchAnalyticsAllowed({ choice, packaged, env, offTheGrid = false }) {
  if (!packaged || env.SANREMES_SMOKE_TEST === "1" || env.CI) return false;
  if (offTheGrid) return false;
  return choice === true;
}

/** The off-the-grid switch as the server's config file on disk has it, for main before the server is up. An unreadable
 * or invalid file reads as off. Never throws. */
export function offTheGridFromConfig(dataDir) {
  try {
    if (typeof dataDir !== "string" || !dataDir) return false;
    const path = join(dataDir, "config.json");
    if (!existsSync(path)) return false;
    const config = JSON.parse(readFileSync(path, "utf8"));
    return config?.features?.offTheGrid === true;
  } catch {
    return false;
  }
}

const allowed = (value, list) => (typeof value === "string" && list.includes(value) ? value : "other");

/**
 * One `desktop_launch` event per stage reached, under a random id made for this launch alone and kept nowhere: it ties
 * the stages of one launch together, never one launch to another, to a page's id or to a person.
 */
export function createLaunchAnalytics({ fetch, choice, lastVersion, version, platform, packaged, env, token = "", now = Date.now, id = randomUUID(), offTheGrid = () => false }) {
  const startedAt = now();
  const firstLaunch = lastVersion === null;
  const updated = !firstLaunch && lastVersion !== version;
  const reached = new Set();
  let serverFailure = null;
  const stage = (name, { reason, hidden } = {}) => {
    if (!LAUNCH_STAGES.includes(name) || reached.has(name)) return;
    reached.add(name);
    if (!token || !launchAnalyticsAllowed({ choice: choice(), packaged, env, offTheGrid: offTheGrid() })) return;
    const why = reason ?? (name === "server_failed" ? serverFailure : undefined);
    const properties = {
      stage: name, ms: Math.max(0, Math.round(now() - startedAt)), first_launch: firstLaunch, updated,
      ...(typeof hidden === "boolean" ? { hidden } : {}), ...(why === undefined || why === null ? {} : { reason: allowed(why, LAUNCH_REASONS) }),
      app_version: version, platform: "desktop", surface: "main", $os: OS[platform] ?? "other", $process_person_profile: false,
    };
    try {
      void Promise.resolve(fetch(ENDPOINT, {
        method: "POST", headers: { "content-type": "application/json" }, credentials: "omit", cache: "no-store",
        body: JSON.stringify({ api_key: token, event: "desktop_launch", distinct_id: id, timestamp: new Date(now()).toISOString(), properties }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })).catch(() => {});
    } catch {}
  };
  return {
    stage,
    /** The latest reason a server child did not come up; sent with `server_failed`. */
    serverFailed(outcome) { serverFailure = outcome; },
    /** A recorded crash: only the main window's page counts. */
    crashed(event) {
      if (event?.kind === "renderer" && event.surface === "main-window" && event.reason !== "clean-exit") stage("page_crashed", { reason: event.reason });
    },
  };
}

/** This app's launch: Electron's own `app` and `session`, and the desktop's kept choices. `dataDir` is the server's
 * data folder, where its config.json holds the off-the-grid switch. */
export function desktopLaunchAnalytics({ app, session, prefs, env = process.env, dataDir = null }) {
  return createLaunchAnalytics({
    fetch: (...args) => session.defaultSession.fetch(...args), choice: () => prefs.analytics(), lastVersion: readLastRunVersion(app.getPath("userData")),
    version: app.getVersion(), platform: process.platform, packaged: app.isPackaged, env,
    token: typeof env.SANREMES_POSTHOG_KEY === "string" ? env.SANREMES_POSTHOG_KEY.trim() : "",
    offTheGrid: () => (dataDir === null ? false : offTheGridFromConfig(dataDir)),
  });
}
