// Hosted Telegram relay core: pairing, device auth, command routing and rate limits. No transport here (server.ts
// owns HTTP/WSS and the Telegram long-poll) so every rule is unit-testable. Security: device secrets and pair codes
// are stored only as SHA-256 hashes; the bot token never enters this module.
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const PAIR_TTL_MS = 3 * 60_000;
export const ALLOWLIST = ["help", "status", "companies", "needs", "ask", "pause", "resume", "unlink"] as const;

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

function hashMatches(secret: string, expectedHash: string): boolean {
  const given = Buffer.from(hashSecret(secret));
  const expected = Buffer.from(expectedHash);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly hits = new Map<string, number[]>();

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  allow(key: string): boolean {
    const at = this.now();
    const recent = (this.hits.get(key) ?? []).filter((hit) => at - hit < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(at);
    this.hits.set(key, recent);
    return true;
  }
}

export interface DeviceRecord {
  deviceId: string;
  secretHash: string;
  chatId: number | null;
  username: string | null;
  pairCodeHash: string | null;
  pairExpiresAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** Device registry with optional JSON-file persistence. One relay instance only: the file is not shared storage,
 * so run a single replica (or accept re-pairing after a restart with no file). */
export class RelayStore {
  private readonly devices = new Map<string, DeviceRecord>();
  private readonly file: string | null;
  private readonly now: () => number;

  constructor(options: { file?: string | null; now?: () => number } = {}) {
    this.file = options.file ?? null;
    this.now = options.now ?? Date.now;
    if (this.file) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, "utf8")) as { devices?: DeviceRecord[] };
        for (const device of parsed.devices ?? []) {
          if (device && typeof device.deviceId === "string" && typeof device.secretHash === "string") {
            this.devices.set(device.deviceId, device);
          }
        }
      } catch {
        // Missing or unreadable file: start empty; devices re-register and re-pair.
      }
    }
  }

  private save(): void {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, `${JSON.stringify({ devices: [...this.devices.values()] }, null, 2)}\n`, { mode: 0o600 });
  }

  get(deviceId: string): DeviceRecord | null {
    return this.devices.get(deviceId) ?? null;
  }

  auth(deviceId: string, secret: string): boolean {
    const device = this.devices.get(deviceId);
    return Boolean(device && typeof secret === "string" && secret && hashMatches(secret, device.secretHash));
  }

  /** First registration binds the secret to the device id; later ones must prove it. Sets a fresh pair code. */
  register(deviceId: string, secret: string, pairCode: string): { ok: true; expiresAt: number } | { ok: false; status: number; error: string } {
    if (!/^[A-Za-z0-9_-]{8,128}$/u.test(deviceId)) return { ok: false, status: 400, error: "deviceId is malformed" };
    if (typeof secret !== "string" || secret.length < 24) return { ok: false, status: 400, error: "secret is too short" };
    if (typeof pairCode !== "string" || !/^[A-Za-z0-9_-]{16,64}$/u.test(pairCode)) return { ok: false, status: 400, error: "pairCode is malformed" };
    const existing = this.devices.get(deviceId);
    if (existing && !hashMatches(secret, existing.secretHash)) {
      return { ok: false, status: 403, error: "device secret does not match this device" };
    }
    const at = this.now();
    const expiresAt = at + PAIR_TTL_MS;
    this.devices.set(deviceId, {
      deviceId,
      secretHash: hashSecret(secret),
      chatId: existing?.chatId ?? null,
      username: existing?.username ?? null,
      pairCodeHash: hashSecret(pairCode),
      pairExpiresAt: expiresAt,
      createdAt: existing?.createdAt ?? at,
      updatedAt: at,
    });
    this.save();
    return { ok: true, expiresAt };
  }

  cancelPair(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (!device) return;
    device.pairCodeHash = null;
    device.pairExpiresAt = null;
    device.updatedAt = this.now();
    this.save();
  }

  /** Consume a /start pair code exactly once. A chat already bound elsewhere moves to the new device. */
  consumePair(code: string, chatId: number, username: string | null): { deviceId: string; movedFrom: string | null } | null {
    if (typeof code !== "string" || !code) return null;
    const at = this.now();
    for (const device of this.devices.values()) {
      if (!device.pairCodeHash || device.pairExpiresAt === null) continue;
      if (at >= device.pairExpiresAt) {
        device.pairCodeHash = null;
        device.pairExpiresAt = null;
        continue;
      }
      if (!hashMatches(code, device.pairCodeHash)) continue;
      let movedFrom: string | null = null;
      for (const other of this.devices.values()) {
        if (other.deviceId !== device.deviceId && other.chatId === chatId) {
          other.chatId = null;
          other.username = null;
          other.updatedAt = at;
          movedFrom = other.deviceId;
        }
      }
      device.chatId = chatId;
      device.username = username;
      device.pairCodeHash = null;
      device.pairExpiresAt = null;
      device.updatedAt = at;
      this.save();
      return { deviceId: device.deviceId, movedFrom };
    }
    this.save();
    return null;
  }

  deviceForChat(chatId: number): DeviceRecord | null {
    for (const device of this.devices.values()) if (device.chatId === chatId) return device;
    return null;
  }

  unlink(deviceId: string): number | null {
    const device = this.devices.get(deviceId);
    if (!device) return null;
    const chatId = device.chatId;
    device.chatId = null;
    device.username = null;
    device.pairCodeHash = null;
    device.pairExpiresAt = null;
    device.updatedAt = this.now();
    this.save();
    return chatId;
  }
}

export type Classified =
  | { kind: "start"; code: string }
  | { kind: "command"; name: string }
  | { kind: "unknown" }
  | { kind: "not-command" };

export function classify(text: string): Classified {
  const match = /^\/([a-z]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/u.exec(text.trim());
  if (!match) return { kind: "not-command" };
  if (match[1] === "start") return { kind: "start", code: (match[2] ?? "").trim() };
  if ((ALLOWLIST as readonly string[]).includes(match[1]!)) return { kind: "command", name: match[1]! };
  return { kind: "unknown" };
}

export type DeviceFrame =
  | { type: "ready"; linked: boolean; chatId: number | null; username: string | null }
  | { type: "linked"; chatId: number; username: string | null }
  | { type: "unlinked" }
  | { type: "command"; id: string; chatId: number; username: string | null; text: string };

export interface RelayCoreDeps {
  store: RelayStore;
  sendTelegram(chatId: number, text: string): Promise<void>;
  now?: () => number;
  chatLimitPerMinute?: number;
  deviceLimitPerMinute?: number;
}

const NOT_LINKED = "This chat is not linked to SanRemes. Open SanRemes Settings → Telegram and scan the pairing code.";
const BAD_PAIR = "That pairing code is expired or already used. Open SanRemes Settings → Telegram for a fresh code.";
const UNKNOWN = "Unknown command. Send /help for the list.";
const OFFLINE = "Your SanRemes is offline right now. Open the app and try again.";
const SLOW_DOWN = "Too many commands. Wait a minute and try again.";

export class RelayCore {
  private readonly deps: RelayCoreDeps;
  private readonly channels = new Map<string, (frame: DeviceFrame) => void>();
  private readonly chatLimiter: RateLimiter;
  private readonly deviceLimiter: RateLimiter;

  constructor(deps: RelayCoreDeps) {
    this.deps = deps;
    this.chatLimiter = new RateLimiter(deps.chatLimitPerMinute ?? 20, 60_000, deps.now);
    this.deviceLimiter = new RateLimiter(deps.deviceLimitPerMinute ?? 60, 60_000, deps.now);
  }

  get store(): RelayStore {
    return this.deps.store;
  }

  /** A device's live WSS channel; returns the detach function. One channel per device: the newest wins. */
  attach(deviceId: string, send: (frame: DeviceFrame) => void): () => void {
    this.channels.set(deviceId, send);
    const device = this.deps.store.get(deviceId);
    send({ type: "ready", linked: device?.chatId != null, chatId: device?.chatId ?? null, username: device?.username ?? null });
    if (device?.chatId != null) send({ type: "linked", chatId: device.chatId, username: device.username });
    return () => {
      if (this.channels.get(deviceId) === send) this.channels.delete(deviceId);
    };
  }

  deviceOnline(deviceId: string): boolean {
    return this.channels.has(deviceId);
  }

  private push(deviceId: string, frame: DeviceFrame): boolean {
    const send = this.channels.get(deviceId);
    if (!send) return false;
    send(frame);
    return true;
  }

  /** One inbound Telegram message. Replies go through sendTelegram; commands forward to the bound device only. */
  async onTelegramMessage(input: { chatId: number; username: string | null; text: string }): Promise<void> {
    const { chatId, username, text } = input;
    if (!this.chatLimiter.allow(`chat:${chatId}`)) {
      await this.deps.sendTelegram(chatId, SLOW_DOWN).catch(() => {});
      return;
    }
    const classified = classify(text);
    if (classified.kind === "start") {
      const bound = this.deps.store.consumePair(classified.code, chatId, username);
      if (!bound) {
        await this.deps.sendTelegram(chatId, BAD_PAIR).catch(() => {});
        return;
      }
      if (bound.movedFrom) this.push(bound.movedFrom, { type: "unlinked" });
      this.push(bound.deviceId, { type: "linked", chatId, username });
      await this.deps.sendTelegram(chatId, "Linked to SanRemes. Send /help for commands.").catch(() => {});
      return;
    }
    const device = this.deps.store.deviceForChat(chatId);
    if (!device) {
      await this.deps.sendTelegram(chatId, NOT_LINKED).catch(() => {});
      return;
    }
    if (classified.kind !== "command") {
      await this.deps.sendTelegram(chatId, UNKNOWN).catch(() => {});
      return;
    }
    if (!this.deviceLimiter.allow(`device:${device.deviceId}`)) {
      await this.deps.sendTelegram(chatId, SLOW_DOWN).catch(() => {});
      return;
    }
    if (classified.name === "unlink") {
      // Unlink works even while the desktop is offline; the desktop learns on its next channel/status check.
      this.deps.store.unlink(device.deviceId);
      this.push(device.deviceId, { type: "unlinked" });
      await this.deps.sendTelegram(chatId, "Unlinked. This chat no longer controls SanRemes.").catch(() => {});
      return;
    }
    const forwarded = this.push(device.deviceId, { type: "command", id: randomUUID(), chatId, username, text });
    if (!forwarded) await this.deps.sendTelegram(chatId, OFFLINE).catch(() => {});
  }

  /** A reply frame from a device goes only to that device's linked chat. */
  async onDeviceReply(deviceId: string, text: string): Promise<boolean> {
    const device = this.deps.store.get(deviceId);
    if (!device || device.chatId === null || typeof text !== "string" || !text) return false;
    if (!this.deviceLimiter.allow(`send:${deviceId}`)) return false;
    await this.deps.sendTelegram(device.chatId, text.slice(0, 4000));
    return true;
  }

  /** Desktop-initiated unlink: drop the binding and tell the chat. */
  async unlinkDevice(deviceId: string): Promise<void> {
    const chatId = this.deps.store.unlink(deviceId);
    this.push(deviceId, { type: "unlinked" });
    if (chatId !== null) {
      await this.deps.sendTelegram(chatId, "Unlinked from SanRemes.").catch(() => {});
    }
  }
}
