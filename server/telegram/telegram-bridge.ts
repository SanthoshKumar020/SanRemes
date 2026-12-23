// Advanced mode only: long-poll the user's own bot directly. The default path is the hosted relay
// (telegram-relay-client.ts), where no bot token ever reaches this app.
import type { TelegramApi, TelegramUpdate } from "./telegram-api.ts";

export interface TelegramBridgeDeps {
  api(): TelegramApi | null;
  offset(): number;
  saveOffset(offset: number): void;
  onMessage(update: TelegramUpdate): Promise<string | null>;
  pollSeconds?: number;
  sleep?(ms: number, signal: AbortSignal): Promise<void>;
  log?(line: string): void;
}

const defaultSleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});

export class TelegramBridge {
  private readonly deps: TelegramBridgeDeps;
  private controller: AbortController | null = null;
  private loop: Promise<void> | null = null;

  constructor(deps: TelegramBridgeDeps) {
    this.deps = deps;
  }

  running(): boolean {
    return this.controller !== null;
  }

  start(): void {
    if (this.controller || !this.deps.api()) return;
    this.controller = new AbortController();
    this.loop = this.run(this.controller.signal).catch(() => {});
  }

  async stop(): Promise<void> {
    this.controller?.abort();
    this.controller = null;
    await this.loop?.catch(() => {});
    this.loop = null;
  }

  private async run(signal: AbortSignal): Promise<void> {
    const sleep = this.deps.sleep ?? defaultSleep;
    let backoffMs = 1_000;
    while (!signal.aborted) {
      const api = this.deps.api();
      if (!api) return;
      try {
        const { updates, nextOffset } = await api.getUpdates(this.deps.offset(), this.deps.pollSeconds ?? 25, signal);
        backoffMs = 1_000;
        if (nextOffset !== this.deps.offset()) this.deps.saveOffset(nextOffset);
        for (const update of updates) {
          if (signal.aborted) return;
          const reply = await this.deps.onMessage(update).catch(() => "Something went wrong handling that. Try /status.");
          if (reply) await api.sendMessage(update.chatId, reply, signal).catch(() => {});
        }
      } catch (error) {
        if (signal.aborted) return;
        // Error text never carries the token (telegram-api.ts); log the kind only.
        this.deps.log?.(`telegram bridge poll failed: ${error instanceof Error ? error.message : "unknown"}`);
        await sleep(backoffMs, signal);
        backoffMs = Math.min(backoffMs * 2, 60_000);
      }
    }
  }
}
