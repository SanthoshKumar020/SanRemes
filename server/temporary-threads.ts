/** Temporary chats: throwaway threads that live only in this server run.
 * Nothing about them is ever written to disk — no registry file, no
 * transcript, no task record — so a restart drops them. */
export interface TemporaryThreadEntry {
  threadId: string;
  botId?: string;
  createdAt: number;
}

export class TemporaryThreads {
  private readonly entries = new Map<string, TemporaryThreadEntry>();

  has(threadId: string): boolean {
    return this.entries.has(threadId);
  }

  mark(threadId: string, botId?: string): void {
    if (!this.entries.has(threadId)) {
      this.entries.set(threadId, { threadId, ...(botId ? { botId } : {}), createdAt: Date.now() });
    }
  }

  clear(threadId: string): void {
    this.entries.delete(threadId);
  }

  ids(): string[] {
    return [...this.entries.keys()];
  }

  idsForBot(botId: string): string[] {
    return [...this.entries.values()].filter((entry) => entry.botId === botId).map((entry) => entry.threadId);
  }

  __resetForTests(): void {
    this.entries.clear();
  }
}

export const temporaryThreads = new TemporaryThreads();

export function isTemporaryThread(threadId: string): boolean {
  return temporaryThreads.has(threadId);
}

export function markThreadTemporary(threadId: string, botId?: string): void {
  temporaryThreads.mark(threadId, botId);
}

export function clearTemporaryThread(threadId: string): void {
  temporaryThreads.clear(threadId);
}

export function temporaryThreadIds(): string[] {
  return temporaryThreads.ids();
}

export function temporaryThreadIdsForBot(botId: string): string[] {
  return temporaryThreads.idsForBot(botId);
}

export function __resetTemporaryThreadsForTests(): void {
  temporaryThreads.__resetForTests();
}
