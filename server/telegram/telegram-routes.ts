// Telegram bridge host + owner-only routes. Default mode is the hosted relay (scan a QR, no token in the app);
// advanced mode long-polls the user's own bot with a token they paste, sealed in the Vault and never returned.
import { randomBytes, randomUUID } from "node:crypto";

import { ownerOrAdmin } from "../request-auth.ts";
import { isJson } from "../routes/logins.ts";
import { PASS, type RouteHandler } from "../routes/table.ts";
import type { VaultStore } from "../vault-store.ts";
import { looksLikeBotToken, TelegramApi, TelegramApiError, type TelegramFetch } from "./telegram-api.ts";
import { TelegramBridge } from "./telegram-bridge.ts";
import { handleTelegramText } from "./telegram-commands.ts";
import { TelegramConfigStore, type TelegramMode } from "./telegram-config.ts";
import { PairManager, pairDeepLink } from "./telegram-pair.ts";
import { TelegramRelayClient, type RelaySocket } from "./telegram-relay-client.ts";

export interface TelegramHostDeps {
  dataDir: string;
  vault: Pick<VaultStore, "telegramToken" | "setTelegramToken" | "telegramDeviceSecret" | "setTelegramDeviceSecret">;
  companies(): Array<{ name: string; status: string; goal: string }>;
  bots(): Array<{ name: string; busy: boolean }>;
  needs(): Array<{ kind: string; text?: string; companyName?: string; app?: string }>;
  pausedAll(): boolean;
  setPausedAll(paused: boolean): void;
  /** Hand a question to the coordinator/default bot; resolves with the honest receipt line. */
  ask(text: string): Promise<string>;
  fetchFn?: TelegramFetch;
  socketFn?: (url: string) => RelaySocket;
  now?: () => number;
}

export interface TelegramHost {
  routes: RouteHandler;
  start(): void;
  stop(): Promise<void>;
  notifyNeedsYou(text: string): Promise<void>;
  notifyMilestone(text: string): Promise<void>;
}

export function createTelegramHost(deps: TelegramHostDeps): TelegramHost {
  const config = new TelegramConfigStore(deps.dataDir);
  const pair = new PairManager(deps.now);
  const api = () => {
    const token = deps.vault.telegramToken();
    return token ? new TelegramApi(token, deps.fetchFn) : null;
  };

  const needsText = () => {
    const items = deps.needs();
    if (!items.length) return "Nothing needs you right now.";
    return ["Needs you:", ...items.slice(0, 10).map((item) => `• ${item.companyName ? `${item.companyName}: ` : ""}${item.text ?? item.app ?? item.kind}`)].join("\n");
  };
  const commandDeps = {
    linkedChatId: () => config.read().linkedChatId,
    tryPair: (code: string, chatId: number, username: string | null) => {
      if (!pair.consume(code)) return false;
      config.update({ linkedChatId: chatId, linkedUsername: username });
      return true;
    },
    status: () => {
      const bots = deps.bots();
      const busy = bots.filter((bot) => bot.busy).length;
      const needs = deps.needs().length;
      return [
        `SanRemes: ${bots.length} bot${bots.length === 1 ? "" : "s"}${busy ? `, ${busy} working` : ""}.`,
        `${deps.companies().length} compan${deps.companies().length === 1 ? "y" : "ies"}.`,
        deps.pausedAll() ? "Every bot is paused." : "Bots are not paused.",
        needs ? `${needs} thing${needs === 1 ? "" : "s"} need${needs === 1 ? "s" : ""} you — /needs.` : "Nothing needs you.",
      ].join("\n");
    },
    companies: () => {
      const companies = deps.companies();
      if (!companies.length) return "No companies yet. Start one in SanRemes.";
      return companies.map((company) => `• ${company.name} (${company.status}) — ${company.goal}`).join("\n");
    },
    needs: needsText,
    ask: (text: string) => deps.ask(text),
    pause: () => { deps.setPausedAll(true); return "Paused. Every bot takes no new work until /resume. Work already running is not stopped."; },
    resume: () => { deps.setPausedAll(false); return "Resumed. Bots can take new work again."; },
    unlink: async () => {
      if (config.read().mode === "relay") await relay.unlink();
      config.update({ linkedChatId: null, linkedUsername: null });
      pair.clear();
      return "Unlinked. This chat no longer controls SanRemes.";
    },
  };

  const bridge = new TelegramBridge({
    api,
    offset: () => config.read().updateOffset,
    saveOffset: (updateOffset) => config.update({ updateOffset }),
    onMessage: (update) => handleTelegramText(update, commandDeps),
  });

  const relay = new TelegramRelayClient({
    relayUrl: () => config.read().relayUrl,
    deviceId: () => config.read().deviceId,
    deviceSecret: () => deps.vault.telegramDeviceSecret(),
    onCommand: (command) => handleTelegramText(command, commandDeps),
    onLinked: (chatId, username) => {
      config.update({ linkedChatId: chatId, linkedUsername: username });
      pair.markLinked();
    },
    onUnlinked: () => config.update({ linkedChatId: null, linkedUsername: null }),
    ...(deps.fetchFn ? { fetchFn: deps.fetchFn } : {}),
    ...(deps.socketFn ? { socketFn: deps.socketFn } : {}),
  });

  const status = () => {
    const current = config.read();
    const tokenConfigured = Boolean(deps.vault.telegramToken());
    return {
      enabled: current.mode === "relay" ? Boolean(current.deviceId && deps.vault.telegramDeviceSecret()) : tokenConfigured,
      mode: current.mode,
      tokenConfigured,
      botUsername: current.botUsername,
      linked: current.linkedChatId !== null,
      linkedUsername: current.linkedUsername,
      notifyOnNeedsYou: current.notifyOnNeedsYou,
      notifyOnMilestone: current.notifyOnMilestone,
      relayUrl: current.relayUrl,
    };
  };

  const pairView = () => {
    const state = pair.state();
    const botUsername = config.read().botUsername;
    if (!state) return { pairId: null, deepLink: null, expiresAt: null, status: "none" };
    return {
      pairId: state.pairId,
      deepLink: botUsername ? pairDeepLink(botUsername, state.code) : null,
      expiresAt: state.expiresAt,
      status: state.status,
    };
  };

  /** Relay mode: mint the device identity once, register a fresh pair code, hold the WSS channel. */
  const enableRelay = async (relayUrl?: string) => {
    const current = config.read();
    const deviceId = current.deviceId ?? randomUUID();
    if (!deps.vault.telegramDeviceSecret()) deps.vault.setTelegramDeviceSecret(randomBytes(32).toString("base64url"));
    config.update({ mode: "relay", deviceId, ...(relayUrl ? { relayUrl } : {}) });
    const created = pair.create();
    const registered = await relay.register(created.code);
    if (registered.botUsername) config.update({ botUsername: registered.botUsername });
    if (registered.expiresAt) pair.adopt({ ...created, expiresAt: registered.expiresAt });
    await bridge.stop();
    relay.start();
    return pairView();
  };

  const notify = async (kind: "needs" | "milestone", text: string) => {
    const current = config.read();
    if (current.linkedChatId === null) return;
    if (kind === "needs" && !current.notifyOnNeedsYou) return;
    if (kind === "milestone" && !current.notifyOnMilestone) return;
    try {
      if (current.mode === "relay") await relay.send(text);
      else await api()?.sendMessage(current.linkedChatId, text);
    } catch {
      // A failed notification never fails the work that raised it.
    }
  };

  const routes: RouteHandler = async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/telegram" && !path.startsWith("/api/telegram/")) return PASS;
    res.setHeader("cache-control", "no-store");
    if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Only the owner can change Telegram settings." });
    if (method !== "GET" && method !== "DELETE" && !isJson(req)) {
      return json(res, 415, { error: "content-type must be application/json" });
    }
    const body = method === "POST" || method === "PATCH"
      ? await readBody(req, 16_384).catch(() => null) as Record<string, unknown> | null
      : null;
    const badBody = () => json(res, 400, { error: "send a JSON object" });

    if (path === "/api/telegram/status") {
      if (method !== "GET") return json(res, 405, { error: "method not allowed" });
      return json(res, 200, status());
    }
    if (path === "/api/telegram/enable") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (body !== null && (typeof body !== "object" || Array.isArray(body))) return badBody();
      const mode = body?.mode as TelegramMode | undefined;
      if (mode !== undefined && mode !== "relay" && mode !== "advanced") return json(res, 400, { error: "mode must be relay or advanced" });
      if (mode === "advanced") {
        if (!deps.vault.telegramToken()) return json(res, 409, { error: "Advanced mode needs your own bot token first: POST /api/telegram/token." });
        config.update({ mode: "advanced" });
        relay.stop();
        bridge.start();
        return json(res, 200, { ...status(), ...pairView() });
      }
      const relayUrl = typeof body?.relayUrl === "string" && /^https?:\/\/[^\s]+$/u.test(body.relayUrl)
        ? body.relayUrl.replace(/\/+$/u, "") : undefined;
      if (body?.relayUrl !== undefined && !relayUrl) return json(res, 400, { error: "relayUrl must be an http(s) URL" });
      try {
        const view = await enableRelay(relayUrl);
        if (!view.deepLink) return json(res, 502, { error: "The relay did not return a bot username; check the relay deployment." });
        return json(res, 200, view);
      } catch (error) {
        return json(res, 502, { error: error instanceof Error ? error.message : "Could not enable Telegram." });
      }
    }
    if (path === "/api/telegram/token") {
      if (method === "DELETE") {
        await bridge.stop();
        deps.vault.setTelegramToken(null);
        if (config.read().mode === "advanced") config.update({ botUsername: null });
        return json(res, 200, status());
      }
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!body || typeof body !== "object" || Array.isArray(body)) return badBody();
      const token = typeof body.token === "string" ? body.token.trim() : "";
      if (!looksLikeBotToken(token)) return json(res, 400, { error: "That does not look like a BotFather token." });
      let bot;
      try {
        bot = await new TelegramApi(token, deps.fetchFn).getMe();
      } catch (error) {
        const detail = error instanceof TelegramApiError ? error.message : "Telegram rejected that token.";
        return json(res, 400, { error: `Telegram did not accept that token: ${detail}` });
      }
      await bridge.stop();
      relay.stop();
      deps.vault.setTelegramToken(token);
      config.update({ mode: "advanced", botUsername: bot.username });
      bridge.start();
      return json(res, 200, status());
    }
    if (path === "/api/telegram/pair") {
      if (method === "GET") return json(res, 200, pairView());
      if (method === "DELETE") {
        pair.cancel();
        if (config.read().mode === "relay") await relay.cancelPair();
        return json(res, 200, pairView());
      }
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (config.read().mode === "relay") {
        try {
          const view = await enableRelay();
          if (!view.deepLink) return json(res, 502, { error: "The relay did not return a bot username; check the relay deployment." });
          return json(res, 200, view);
        } catch (error) {
          return json(res, 502, { error: error instanceof Error ? error.message : "Could not start pairing." });
        }
      }
      if (!deps.vault.telegramToken() || !config.read().botUsername) {
        return json(res, 409, { error: "Add your bot token first (advanced mode), or enable relay mode." });
      }
      pair.create();
      return json(res, 200, pairView());
    }
    if (path === "/api/telegram/unlink") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (config.read().mode === "relay") await relay.unlink();
      config.update({ linkedChatId: null, linkedUsername: null });
      pair.clear();
      return json(res, 200, status());
    }
    if (path === "/api/telegram/settings") {
      if (method !== "PATCH") return json(res, 405, { error: "method not allowed" });
      if (!body || typeof body !== "object" || Array.isArray(body)) return badBody();
      const patch: { notifyOnNeedsYou?: boolean; notifyOnMilestone?: boolean } = {};
      for (const key of ["notifyOnNeedsYou", "notifyOnMilestone"] as const) {
        if (body[key] === undefined) continue;
        if (typeof body[key] !== "boolean") return json(res, 400, { error: `${key} must be true or false` });
        patch[key] = body[key];
      }
      config.update(patch);
      return json(res, 200, status());
    }
    return json(res, 404, { error: "not found" });
  };

  return {
    routes,
    start() {
      const current = config.read();
      if (current.mode === "relay") {
        if (current.deviceId && deps.vault.telegramDeviceSecret()) relay.start();
      } else if (deps.vault.telegramToken()) {
        bridge.start();
      }
    },
    async stop() {
      relay.stop();
      await bridge.stop();
    },
    notifyNeedsYou: (text) => notify("needs", text),
    notifyMilestone: (text) => notify("milestone", text),
  };
}
