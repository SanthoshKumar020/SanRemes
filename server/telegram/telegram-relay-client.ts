// Relay mode (the default): this desktop is a client of the hosted Telegram relay. It registers a device id +
// secret and a one-time pair code over HTTPS, then holds a WSS channel the relay forwards allowlisted commands on.
// No bot token ever reaches this app; replies and notifications go back through the relay.
import type { TelegramFetch } from "./telegram-api.ts";

export interface RelaySocket {
  send(data: string): void;
  close(): void;
  addEventListener(type: "open" | "message" | "close" | "error", listener: (event: { data?: unknown }) => void): void;
}

export interface RelayCommand {
  id: string;
  chatId: number;
  username: string | null;
  text: string;
}

export interface RelayClientDeps {
  relayUrl(): string;
  deviceId(): string | null;
  deviceSecret(): string | null;
  onCommand(command: RelayCommand): Promise<string | null>;
  onLinked(chatId: number, username: string | null): void;
  onUnlinked(): void;
  fetchFn?: TelegramFetch;
  socketFn?: (url: string) => RelaySocket;
  sleep?(ms: number, signal: AbortSignal): Promise<void>;
  log?(line: string): void;
}

export class RelayError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "RelayError";
    this.status = status;
  }
}

const defaultSleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});

export class TelegramRelayClient {
  private readonly deps: RelayClientDeps;
  private readonly fetchFn: TelegramFetch;
  private controller: AbortController | null = null;
  private socket: RelaySocket | null = null;

  constructor(deps: RelayClientDeps) {
    this.deps = deps;
    this.fetchFn = deps.fetchFn ?? ((url, init) => fetch(url, init));
  }

  running(): boolean {
    return this.controller !== null;
  }

  private async call(path: string, body: Record<string, unknown>, authed = false): Promise<Record<string, unknown>> {
    const secret = this.deps.deviceSecret();
    let response;
    try {
      response = await this.fetchFn(`${this.deps.relayUrl()}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(authed && secret ? { authorization: `Bearer ${secret}` } : {}) },
        body: JSON.stringify(body),
      });
    } catch {
      throw new RelayError(0, "Could not reach the Telegram relay. Check the relay URL and your connection.");
    }
    const reply = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new RelayError(response.status, typeof reply.error === "string" && reply.error ? reply.error : `The Telegram relay answered ${response.status}.`);
    }
    return reply;
  }

  async health(): Promise<{ ok: boolean; botUsername: string | null }> {
    try {
      const response = await this.fetchFn(`${this.deps.relayUrl()}/health`, { method: "GET" });
      const reply = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: response.ok && reply.ok === true, botUsername: typeof reply.botUsername === "string" ? reply.botUsername : null };
    } catch {
      return { ok: false, botUsername: null };
    }
  }

  /** Register (or re-register) this device with a fresh one-time pair code. */
  async register(pairCode: string): Promise<{ botUsername: string | null; expiresAt: number | null }> {
    const deviceId = this.deps.deviceId();
    const secret = this.deps.deviceSecret();
    if (!deviceId || !secret) throw new RelayError(0, "This device has no relay identity yet.");
    const reply = await this.call("/v1/devices/register", { deviceId, secret, pairCode });
    return {
      botUsername: typeof reply.botUsername === "string" ? reply.botUsername : null,
      expiresAt: typeof reply.expiresAt === "number" ? reply.expiresAt : null,
    };
  }

  async cancelPair(): Promise<void> {
    const deviceId = this.deps.deviceId();
    if (deviceId) await this.call(`/v1/devices/${encodeURIComponent(deviceId)}/pair/cancel`, {}, true).catch(() => {});
  }

  async unlink(): Promise<void> {
    const deviceId = this.deps.deviceId();
    if (deviceId) await this.call(`/v1/devices/${encodeURIComponent(deviceId)}/unlink`, {}, true).catch(() => {});
  }

  /** A notification to the linked chat, through the relay. */
  async send(text: string): Promise<void> {
    const deviceId = this.deps.deviceId();
    if (!deviceId) return;
    await this.call(`/v1/devices/${encodeURIComponent(deviceId)}/send`, { text }, true);
  }

  start(): void {
    if (this.controller || !this.deps.deviceId() || !this.deps.deviceSecret()) return;
    this.controller = new AbortController();
    void this.connectLoop(this.controller.signal).catch(() => {});
  }

  stop(): void {
    this.controller?.abort();
    this.controller = null;
    this.socket?.close();
    this.socket = null;
  }

  private async connectLoop(signal: AbortSignal): Promise<void> {
    const sleep = this.deps.sleep ?? defaultSleep;
    let backoffMs = 1_000;
    while (!signal.aborted) {
      try {
        await this.connectOnce(signal);
        backoffMs = 1_000;
      } catch {
        if (signal.aborted) return;
        this.deps.log?.("telegram relay channel dropped; reconnecting");
      }
      if (signal.aborted) return;
      await sleep(backoffMs, signal);
      backoffMs = Math.min(backoffMs * 2, 60_000);
    }
  }

  private connectOnce(signal: AbortSignal): Promise<void> {
    const deviceId = this.deps.deviceId();
    const secret = this.deps.deviceSecret();
    if (!deviceId || !secret) return Promise.resolve();
    const url = `${this.deps.relayUrl().replace(/^http/u, "ws")}/v1/device`;
    const socket = this.deps.socketFn ? this.deps.socketFn(url) : (new WebSocket(url) as unknown as RelaySocket);
    this.socket = socket;
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      signal.addEventListener("abort", () => { socket.close(); done(); }, { once: true });
      socket.addEventListener("open", () => {
        // The secret travels in the first frame, never in the URL.
        socket.send(JSON.stringify({ type: "auth", deviceId, secret }));
      });
      socket.addEventListener("message", (event) => {
        void this.onFrame(socket, event.data).catch(() => {});
      });
      socket.addEventListener("close", done);
      socket.addEventListener("error", done);
    });
  }

  private async onFrame(socket: RelaySocket, data: unknown): Promise<void> {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(String(data)) as Record<string, unknown>;
    } catch {
      return;
    }
    if (frame.type === "ready" && frame.linked === false) {
      this.deps.onUnlinked();
    } else if (frame.type === "linked" && typeof frame.chatId === "number") {
      this.deps.onLinked(frame.chatId, typeof frame.username === "string" ? frame.username : null);
    } else if (frame.type === "unlinked") {
      this.deps.onUnlinked();
    } else if (frame.type === "command" && typeof frame.id === "string" && typeof frame.chatId === "number" && typeof frame.text === "string") {
      const reply = await this.deps.onCommand({
        id: frame.id, chatId: frame.chatId,
        username: typeof frame.username === "string" ? frame.username : null, text: frame.text,
      }).catch(() => "Something went wrong handling that. Try /status.");
      if (reply) socket.send(JSON.stringify({ type: "reply", id: frame.id, text: reply }));
    }
  }
}
