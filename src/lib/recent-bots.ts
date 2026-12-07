/** The ready-made bots the person recently opened to review, newest first. The catalog itself keeps no
 * history, so the review dialog records it here, on this computer only. */
import { readyBot } from "./ready-bots";

const KEY = "sanremes:recent-ready-bots";
export const RECENT_BOTS_LIMIT = 8;

export interface RecentBot {
  id: string;
  at: number;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function store(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function read(storage: Store | null): RecentBot[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is RecentBot => typeof entry === "object" && entry !== null
        && typeof (entry as RecentBot).id === "string" && typeof (entry as RecentBot).at === "number"
        && readyBot((entry as RecentBot).id) !== undefined)
      .sort((a, b) => b.at - a.at)
      .slice(0, RECENT_BOTS_LIMIT);
  } catch {
    return [];
  }
}

/** Record that the person opened a ready-made bot to review. A re-open moves it to the front. */
export function recordReadyBotViewed(id: string, now = Date.now(), storage: Store | null = store()): void {
  if (!readyBot(id) || !storage) return;
  const next = [{ id, at: now }, ...read(storage).filter((entry) => entry.id !== id)].slice(0, RECENT_BOTS_LIMIT);
  try {
    storage.setItem(KEY, JSON.stringify(next));
  } catch {
    storage.removeItem(KEY);
  }
}

/** The recently viewed ready-made bots, newest first, as catalog bots. */
export function recentReadyBots(storage: Store | null = store()): RecentBot[] {
  return read(storage);
}

export function recentReadyBotIds(storage: Store | null = store()): string[] {
  return read(storage).map((entry) => entry.id);
}
