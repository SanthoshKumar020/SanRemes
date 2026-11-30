export type SearchScope = "all" | "this";
export type SearchDateFilter = "any" | "today" | "week" | "month";
export type SearchTypeFilter = "all" | "yours" | "replies" | "activity";

export interface SearchFilters {
  scope: SearchScope;
  /** One chat's id (a bot or a room), or null for every chat. */
  chatId: string | null;
  date: SearchDateFilter;
  type: SearchTypeFilter;
}

export const DEFAULT_SEARCH_FILTERS: SearchFilters = { scope: "all", chatId: null, date: "any", type: "all" };

function startOfDay(now: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Earliest message timestamp (ms) a date filter keeps, or 0 for any time. */
export function searchDateCutoff(date: SearchDateFilter, now = Date.now()): number {
  const day = 24 * 60 * 60 * 1000;
  return date === "today" ? startOfDay(now) : date === "week" ? now - 7 * day : date === "month" ? now - 30 * day : 0;
}

/** The server query params for a filter set: the server narrows the whole history, not just the hits in hand. */
export function searchServerParams(filters: SearchFilters, now = Date.now()): { since?: number; role?: "user" | "bot"; kind?: "text" | "activity" } {
  const since = searchDateCutoff(filters.date, now);
  return {
    ...(since ? { since } : {}),
    ...(filters.type === "yours" ? { role: "user" as const } : {}),
    ...(filters.type === "replies" ? { role: "bot" as const, kind: "text" as const } : {}),
    ...(filters.type === "activity" ? { kind: "activity" as const } : {}),
  };
}

/** Every chat, for the bot filter: each id with its name, whether or not it has a hit yet. */
export function allSearchChats(
  bots: Array<{ id: string; name: string }>,
  groups: Array<{ id: string; name: string }>,
): Array<{ id: string; name: string }> {
  return [...bots, ...groups]
    .map((chat) => ({ id: chat.id, name: chat.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
