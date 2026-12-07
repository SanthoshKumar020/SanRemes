/** A bot's temporary chats, from the `temporaryThreadIds` field on WireBot. */
export function temporaryThreadIdsOf(bot: unknown): ReadonlySet<string> {
  if (typeof bot !== "object" || bot === null) return new Set();
  const ids = (bot as { temporaryThreadIds?: unknown }).temporaryThreadIds;
  return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
}

export function isTemporaryThread(bot: unknown, threadId: string): boolean {
  return temporaryThreadIdsOf(bot).has(threadId);
}
