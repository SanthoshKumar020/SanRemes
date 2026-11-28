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
}
