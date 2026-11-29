import type { SearchHit } from "@/lib/search-hit";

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

/** The client-side filters over the hits the server returned. Scope is server-side (`?threadId=`); these
 * narrow the forty hits in hand, so they never hide a hit the server did not send. */
export function filterSearchHits(hits: SearchHit[], filters: SearchFilters, now = Date.now()): SearchHit[] {
  const day = 24 * 60 * 60 * 1000;
  const cutoff = filters.date === "today"
    ? startOfDay(now)
    : filters.date === "week"
      ? now - 7 * day
      : filters.date === "month"
        ? now - 30 * day
        : 0;
  return hits.filter((hit) => {
    if (filters.chatId && hit.botId !== filters.chatId && hit.groupId !== filters.chatId) return false;
    if (filters.type === "yours" && hit.role !== "user") return false;
    if (filters.type === "replies" && (hit.role !== "bot" || hit.kind !== "text")) return false;
    if (filters.type === "activity" && hit.kind !== "activity") return false;
    if (hit.at < cutoff) return false;
    return true;
  });
}

/** The chats the hits came from, for the bot filter: each id with the name the hit carries. */
export function searchHitChats(hits: SearchHit[]): Array<{ id: string; name: string }> {
  const chats = new Map<string, string>();
  for (const hit of hits) {
    const id = hit.botId ?? hit.groupId;
    if (id && !chats.has(id)) chats.set(id, hit.from ?? hit.name);
  }
  return [...chats].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
