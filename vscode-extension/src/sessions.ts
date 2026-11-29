/** Session history: past threads, with their messages, kept in VS Code's
 * globalState so a chat can be reopened after a reload. The store is the
 * smallest Memento-shaped interface, so this is testable without VS Code. */

export interface ChatEntry {
  role: "user" | "bot" | "notice" | "error";
  text: string;
}

export interface SessionRecord {
  threadId: string;
  /** Bot the thread belongs to; sessions without one predate bot switching. */
  botId?: string;
  title: string;
  updatedAt: number;
  entries: ChatEntry[];
}

/** One tab in the session tab bar: the id, the title, when it was last
 * touched, and the mode tag it is filed under (direct:<provider>:<mode> or
 * bot:<botId>:<mode>), so tabs never mix chats from different modes. */
export interface SessionTab {
  id: string;
  title: string;
  updatedAt: number;
  modeTag: string;
}

export function sessionTab(record: SessionRecord): SessionTab {
  return {
    id: record.threadId,
    title: record.title || sessionTitle(record.entries),
    updatedAt: record.updatedAt,
    modeTag: record.botId ?? "untagged",
  };
}

/** Tabs in recency order, newest first. */
export function listSessionTabs(records: SessionRecord[]): SessionTab[] {
  return [...records].sort((a, b) => b.updatedAt - a.updatedAt).map(sessionTab);
}

/** A fresh record for a new tab, filed under the current mode tag. */
export function newSessionRecord(threadId: string, modeTag: string): SessionRecord {
  return { threadId, botId: modeTag, title: "New chat", updatedAt: Date.now(), entries: [] };
}

export interface SessionStoreShape {
  get(key: string): unknown;
  /** PromiseLike, because vscode.Memento.update returns a Thenable, not a Promise. */
  update(key: string, value: unknown): PromiseLike<void>;
}

export const SESSIONS_KEY = "sanremes.sessions";
/** Most sessions kept, and most messages kept per session. */
export const MAX_SESSIONS = 20;
export const MAX_ENTRIES_PER_SESSION = 200;

export function sessionTitle(entries: ChatEntry[]): string {
  const first = entries.find((entry) => entry.role === "user");
  const text = (first?.text ?? "New chat").replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

export class SessionStore {
  constructor(private readonly store: SessionStoreShape) {}

  list(): SessionRecord[] {
    const raw = this.store.get(SESSIONS_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is SessionRecord =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as SessionRecord).threadId === "string" &&
        Array.isArray((item as SessionRecord).entries),
    );
  }

  async save(record: SessionRecord): Promise<void> {
    const trimmed: SessionRecord = {
      ...record,
      title: record.title || sessionTitle(record.entries),
      entries: record.entries.slice(-MAX_ENTRIES_PER_SESSION),
    };
    const rest = this.list().filter((item) => item.threadId !== record.threadId);
    const next = [trimmed, ...rest].slice(0, MAX_SESSIONS);
    await this.store.update(SESSIONS_KEY, next);
  }

  async remove(threadId: string): Promise<void> {
    const next = this.list().filter((item) => item.threadId !== threadId);
    await this.store.update(SESSIONS_KEY, next);
  }

  /** Close a tab: the same as removing its session. */
  async close(threadId: string): Promise<void> {
    await this.remove(threadId);
  }

  /** Rename a tab; the title stays as typed, untruncated. */
  async rename(threadId: string, title: string): Promise<void> {
    const next = this.list().map((item) => (item.threadId === threadId ? { ...item, title: title.trim() || item.title, updatedAt: Date.now() } : item));
    await this.store.update(SESSIONS_KEY, next);
  }

  /** Tabs in recency order, newest first. */
  listTabs(): SessionTab[] {
    return listSessionTabs(this.list());
  }

  /** Switch to a tab: its record, or undefined when it is gone. */
  switchTo(threadId: string): SessionRecord | undefined {
    return this.list().find((item) => item.threadId === threadId);
  }
}
