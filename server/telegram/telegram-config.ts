// Telegram bridge settings in <data>/telegram.json (0600). Secrets never live here: the advanced-mode bot token and
// the relay device secret are sealed in the Vault (vault-store.ts telegram accessors); this file holds only ids,
// usernames, the mode and the notify toggles.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "../atomic.ts";

export type TelegramMode = "relay" | "advanced";

/** Placeholder until the hosted relay is deployed; override with SANREMES_TELEGRAM_RELAY_URL or the enable call. */
export const DEFAULT_RELAY_URL = "https://telegram-relay.example.com";

export interface TelegramConfig {
  mode: TelegramMode;
  relayUrl: string;
  /** Relay device id (not a secret; the device secret is sealed in the Vault). */
  deviceId: string | null;
  botUsername: string | null;
  linkedChatId: number | null;
  linkedUsername: string | null;
  notifyOnNeedsYou: boolean;
  notifyOnMilestone: boolean;
  /** Advanced-mode long-poll offset, so a restart does not replay old commands. */
  updateOffset: number;
}

const DEFAULTS: TelegramConfig = {
  mode: "relay",
  relayUrl: DEFAULT_RELAY_URL,
  deviceId: null,
  botUsername: null,
  linkedChatId: null,
  linkedUsername: null,
  notifyOnNeedsYou: true,
  notifyOnMilestone: true,
  updateOffset: 0,
};

function clean(raw: unknown): TelegramConfig {
  const row = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Partial<TelegramConfig>;
  return {
    mode: row.mode === "advanced" ? "advanced" : "relay",
    relayUrl: typeof row.relayUrl === "string" && /^https?:\/\/[^\s]+$/u.test(row.relayUrl) ? row.relayUrl.replace(/\/+$/u, "") : DEFAULTS.relayUrl,
    deviceId: typeof row.deviceId === "string" && row.deviceId ? row.deviceId : null,
    botUsername: typeof row.botUsername === "string" && row.botUsername ? row.botUsername : null,
    linkedChatId: typeof row.linkedChatId === "number" && Number.isSafeInteger(row.linkedChatId) ? row.linkedChatId : null,
    linkedUsername: typeof row.linkedUsername === "string" && row.linkedUsername ? row.linkedUsername : null,
    notifyOnNeedsYou: row.notifyOnNeedsYou !== false,
    notifyOnMilestone: row.notifyOnMilestone !== false,
    updateOffset: typeof row.updateOffset === "number" && Number.isSafeInteger(row.updateOffset) && row.updateOffset > 0 ? row.updateOffset : 0,
  };
}

export class TelegramConfigStore {
  private readonly file: string;
  private readonly dir: string;
  private cache: TelegramConfig | null = null;

  constructor(dataDir: string) {
    this.dir = dataDir;
    this.file = join(dataDir, "telegram.json");
  }

  read(): TelegramConfig {
    if (this.cache) return { ...this.cache };
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
    } catch {
      parsed = null;
    }
    this.cache = clean(parsed);
    if (!this.cache.relayUrl || this.cache.relayUrl === DEFAULT_RELAY_URL) {
      const fromEnv = process.env.SANREMES_TELEGRAM_RELAY_URL?.trim();
      if (fromEnv && /^https?:\/\/[^\s]+$/u.test(fromEnv)) this.cache = { ...this.cache, relayUrl: fromEnv.replace(/\/+$/u, "") };
    }
    return { ...this.cache };
  }

  update(patch: Partial<TelegramConfig>): TelegramConfig {
    const next = clean({ ...this.read(), ...patch });
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    this.cache = next;
    return { ...next };
  }
}
