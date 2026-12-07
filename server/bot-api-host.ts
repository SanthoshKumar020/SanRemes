// The Bot API's two sides. Outside: `POST /hooks/api/bots/<id>/messages` on the webhook receiver, a bearer key, a
// message in, the bot's reply out; the turn it starts is outside work (the "api" trigger), so it never acts for the
// person, is told the message came from outside, and anything that needs an approval waits for the person in the thread.
// Inside: the app's routes to switch it on, mint a key and switch it off, open only to whoever may edit the bot.
// Security: the owner may mark a key as acting for them (`acts-as-owner`, off by default, owner only, never on a team's
// Cloud or a hosted workspace without the operator's policy). A thread such a key opens runs at the bot's own level with
// its saved allowances, as the owner's work, and is not outside; the never-list, the safety floor and the level's own
// holds still apply. That holds only while the key still acts as the owner and the server still allows it: otherwise the
// thread is fenced like any other API thread, and the key can't go on in it.
import type { ServerResponse } from "node:http";
import { z } from "zod";

import { redactSecretsInText } from "../shared/redact.ts";
import { BOT_API_UPGRADE, botApiEndpoint, type BotApiReply } from "../shared/bot-api.ts";
import type { AdminActionRow } from "./admin-activity.ts";
import { isAllowedIp } from "./bot-api-allowlist.ts";
import { BOT_API_MAX_MESSAGE_CHARS, BOT_API_MAX_PENDING, BotApiManager, botApiOwnerPrompt, botApiPrompt, withoutAttachedImages, type BotApiAttempt, type BotApiStatus } from "./bot-api.ts";
import { BotApiPairing, pairingMessage, type PairedSender, type PairingRequest } from "./bot-api-pairing.ts";
import type { AppConfig } from "./config.ts";
import { personKey } from "./person-key.ts";
import type { RequestAuth } from "./request-auth.ts";
import { createBotApiExtendedDoor } from "./routes/bot-api-extended.ts";
import { PASS, type RouteHandler } from "./routes/table.ts";
import { parseJson, schemaIssue } from "./schema.ts";
import type { Message, Store } from "./store.ts";
import { bearerSecret, header, json, readRawBody, type IngressDoor } from "./webhook-ingress.ts";

/** How long a call waits by default before answering "working" with its thread id. Under the 60 s that Fly's proxy is reported
 * (community.fly.io, staff replies, 2022-2024) to allow a connection with no bytes: a dropped answer would lose the thread id. */
export const BOT_API_DEFAULT_WAIT_MS = 50_000;
const BOT_API_MAX_WAIT_MS = 5 * 60_000;
const POLL_MS = 250;
const PUBLIC_PATH = /^\/hooks\/api\/bots\/([\w-]{1,128})\/messages$/;
const APP_PATH = /^\/api\/bots\/([\w-]{1,128})\/bot-api(?:\/(new-key|acts-as-owner|pairing(?:\/approve|\/revoke)?))?$/;

const callSchema = z.object({
  message: z.string().min(1).max(BOT_API_MAX_MESSAGE_CHARS),
  thread: z.string().regex(/^[\w-]{1,128}$/).optional(),
  /** Who is writing, as the bridge reports them: the channel (telegram, whatsapp) and their id on it. Without it the
   * server cannot tell one DM sender from another, so pairing has nothing to gate on. */
  sender: z.object({
    channel: z.string().regex(/^[a-z0-9-]{1,32}$/),
    id: z.string().regex(/^[\w-]{1,128}$/),
    label: z.string().min(1).max(200).optional(),
  }).optional(),
  /** Seconds to wait for the reply, for a caller that knows nothing in its path drops a quiet connection. */
  wait: z.number().min(0).max(BOT_API_MAX_WAIT_MS / 1000).optional(),
  /** Ask for server-sent events instead of one whole answer: `started`, then
   * `working` while the bot works, then one terminal event. */
  stream: z.boolean().optional(),
});
const switchSchema = z.object({ enabled: z.boolean() });

/** One server-sent event on a streamed call. The engine answers whole — a
 * turn has no token callback — so there is no token event: `working` is
 * progress while the turn runs, and `reply` carries the whole answer when it
 * settles. A caller that disconnects stops the events, not the turn. */
export type BotApiStreamEvent =
  | { type: "started"; thread: string }
  | { type: "working"; thread: string; elapsedMs: number }
  | { type: "needs_approval"; thread: string }
  | { type: "reply"; thread: string; reply: string }
  | { type: "still_working"; thread: string }
  | { type: "error"; thread?: string; error: string };

/** How long a streamed GET follows a thread that is still working. */
export const BOT_API_STREAM_FOLLOW_MS = 5 * 60_000;
/** How often a stream says `working` while nothing else changed. */
const STREAM_WORKING_MS = 2_000;

/** Headers for a server-sent event stream; the same set the browser-live viewer uses. */
function openSse(res: ServerResponse): void {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
}

function writeSse(res: ServerResponse, event: BotApiStreamEvent): void {
  res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

type TurnOutcome = { ok: boolean; text: string; cards?: unknown };

export interface BotApiTurnOptions {
  threadId: string;
  automationSource: "api";
  unattended: true;
  userMessage: Message;
  onSettled: (outcome: TurnOutcome) => void;
  onDispatchError: (message: string) => void;
}

export interface BotApiHostDeps {
  store: Pick<Store, "bot" | "bots" | "groups" | "taskByThread" | "createTask" | "patchTask" | "appendMessage" | "messagesFor" | "onChange" | "branchMessage" | "activeLeaf" | "setActiveLeaf" | "tasks">;
  /** The live app config, for the extended door's connected-apps authorize call. */
  config?: () => AppConfig;
  dataDir?: string;
  startTurn(botId: string, text: string, opts: BotApiTurnOptions): Promise<unknown>;
  threadBusy(botId: string, threadId: string): boolean;
  /** Whether a new turn would start now, before anything is written. */
  canStart(botId: string, threadId: string): boolean;
  /** This bot's AI can run a turn with no shell and no tools; one that can't doesn't take a call. */
  canConfine(botId: string): boolean;
  /** A thread the API opened whose turn never started. */
  discard?(botId: string, threadId: string): void;
  /** False on a plan that doesn't include the Bot API; asked on every call, so an upgrade counts at once. Absent: included. */
  included?(): boolean;
  /** A thread the API just opened: whose it is on a Cloud. */
  opened?(threadId: string): void;
  /** The webhook receiver's public base, as the app advertises it for webhooks. */
  hooksBaseUrl(): string;
  /** Why this person may not change the bot's API; null when they may. */
  manageRefusal(auth: RequestAuth, botId: string): string | null;
  /** The same claim a webhook delivery makes on arrival (wakes, moves, maintenance). */
  claimRequest?(): () => void;
  /** The addresses that may call the Bot API at all, read fresh on every call so a change counts at once. Absent: unrestricted. */
  allowlist?(): readonly string[];
  /** Settings → Activity on a Team Cloud. */
  record?(auth: RequestAuth, row: Omit<AdminActionRow, "at" | "actor">): void;
  /** Whether a key may act as the owner here. Absent: never. */
  actsAsOwner?: {
    /** This server allows it now: one person's own, or a hosted workspace under the operator's policy. Asked on every call. */
    available(): boolean;
    /** Why this person may not mark a key; null for the owner. */
    refusal(auth: RequestAuth): string | null;
  };
  manager?: BotApiManager;
  /** DM pairing for this bot's callers. Absent: a fresh store. */
  pairing?: BotApiPairing;
  waitMs?: number;
}

/** `detail` is kept with the call for the person; the caller only ever gets `message`, so no engine error, path or
 * internal wording leaves through the door. */
function fail(status: number, message: string, detail?: string): never {
  throw Object.assign(new Error(message), { status, detail, forCaller: true });
}

/** Words written for a caller, or the fixed ones: an unexpected error's own text could name anything. */
function callerWords(error: unknown): string {
  return z.object({ forCaller: z.literal(true), message: z.string() }).safeParse(error).data?.message ?? COULD_NOT_ANSWER;
}

const COULD_NOT_ANSWER = "The bot could not answer. Open this thread in the app to see why.";
const BUSY = "The bot is busy. Try again soon.";
const CAPPED = "This bot has reached a usage cap its owner set, so it takes no new calls for now.";
const CANNOT_CONFINE = "This bot's AI can't take Bot API calls. Choose another AI for this bot.";
const NO_LONGER_OWNER = "This thread was opened with a key that acted as the bot's owner, and the key no longer does. Start a new thread.";
const ACTS_AS_OWNER_NEVER = "A key can't act as the owner here.";

function detailOf(error: unknown): string {
  const parsed = z.object({ detail: z.string() }).safeParse(error);
  return redactSecretsInText(parsed.success ? parsed.data.detail : error instanceof Error ? error.message : String(error));
}

const minter = (auth: RequestAuth) => (auth.kind === "session" ? personKey(auth.session) : undefined);

function statusOf(error: unknown): number {
  const parsed = z.object({ status: z.number().int() }).safeParse(error);
  return parsed.success ? parsed.data.status : 500;
}

/** A card the bot put to the person and nobody has answered: the call stops there. */
function pendingCard(lines: readonly Message[]): boolean {
  return lines.some((line) => line.card?.requestId !== undefined && !line.card.answered && !line.card.dismissed);
}

function replyText(lines: readonly Message[]): string {
  return redactSecretsInText(lines.filter((line) => line.role === "bot" && line.kind === "text" && typeof line.text === "string" && line.text.trim())
    .map((line) => line.text!.trim()).join("\n\n"));
}

export function createBotApiHost(deps: BotApiHostDeps) {
  const manager = deps.manager ?? new BotApiManager();
  const pairing = deps.pairing ?? new BotApiPairing();
  const extended = createBotApiExtendedDoor({ store: deps.store, config: deps.config, dataDir: deps.dataDir });
  const waitMs = deps.waitMs ?? BOT_API_DEFAULT_WAIT_MS;
  /** Turns the API started that have not settled, per bot: the pending cap counts these. */
  const running = new Map<string, Set<string>>();
  deps.store.onChange((change) => { if (change.type === "bot.deleted") { manager.removeForBot(change.botId); pairing.removeForBot(change.botId); } });

  const included = () => deps.included?.() !== false;
  /** The key acts as the owner, and this server allows that now. */
  const asOwner = (botId: string) => manager.actsAsOwner(botId) && deps.actsAsOwner?.available() === true;
  const pendingFor = (botId: string) => {
    const set = running.get(botId);
    for (const threadId of set ?? []) if (!deps.threadBusy(botId, threadId)) set!.delete(threadId);
    return set?.size ?? 0;
  };
  const markRunning = (botId: string, threadId: string, on: boolean) => {
    const set = running.get(botId) ?? new Set<string>();
    if (on) set.add(threadId); else set.delete(threadId);
    if (set.size) running.set(botId, set); else running.delete(botId);
  };

  /** The thread as the caller sees it now: only what answers the caller's own last message, up to the next thing anyone
   * else typed there. A person's words and the bot's answers to them stay in the app. */
  function threadState(botId: string, threadId: string): BotApiReply {
    const lines = deps.store.messagesFor(threadId);
    const last = lines.findLastIndex((line) => line.role === "user" && line.via === "api");
    const rest = lines.slice(last + 1);
    const next = rest.findIndex((line) => line.role === "user");
    const after = next === -1 ? rest : rest.slice(0, next);
    if (pendingCard(after)) return { thread: threadId, status: "needs_approval" };
    if (deps.threadBusy(botId, threadId)) return { thread: threadId, status: "working" };
    return { reply: replyText(after), thread: threadId };
  }

  async function runCall(botId: string, call: z.output<typeof callSchema>, turnStarted: () => void, keyAsOwner: boolean, onProgress?: (event: BotApiStreamEvent) => void): Promise<{ status: number; body: BotApiReply }> {
    const store = deps.store;
    let threadId = call.thread;
    // A thread keeps what it was opened as: a fenced one stays fenced whatever the key does now.
    let owned = keyAsOwner;
    if (threadId !== undefined) {
      const task = store.taskByThread(botId, threadId);
      // Only a thread this API opened: the caller never writes into the person's own conversations.
      if (!task || task.botApi !== true) fail(404, "no such thread");
      owned = task.botApiAsOwner === true;
      if (owned && !keyAsOwner) fail(403, NO_LONGER_OWNER);
      if (deps.threadBusy(botId, threadId)) return { status: 409, body: { thread: threadId, status: "working" } };
    }
    if (!deps.canStart(botId, threadId ?? "")) fail(409, BUSY, "The bot already had as many conversations going as it may");
    const message = withoutAttachedImages(call.message);
    let opened = false;
    if (threadId === undefined) {
      // Asks from the start, with none of the bot's saved allowances: nothing may answer an approval for an outside caller.
      // A key acting as the owner opens it at the bot's own level with its saved allowances instead, as the owner's work.
      const task = store.createTask(botId, message.slice(0, 80), false, undefined, undefined, owned ? undefined : "ask", undefined, undefined, (created) => deps.opened?.(created.threadId));
      if (!task) fail(404, "no such bot");
      threadId = task.threadId;
      opened = true;
      store.patchTask(botId, threadId, owned ? { botApi: true, botApiAsOwner: true } : { botApi: true, outside: true });
    }
    const receivedAt = Date.now();
    const userMessage = store.appendMessage(threadId, { role: "user", kind: "text", text: message, via: "api", ...(owned ? { apiAsOwner: true as const } : {}) });
    const after = () => { const all = store.messagesFor(threadId!); return all.slice(all.findIndex((line) => line.id === userMessage.id) + 1); };
    let settled: TurnOutcome | undefined;
    let dispatchError: string | undefined;
    markRunning(botId, threadId, true);
    try {
      await deps.startTurn(botId, owned ? botApiOwnerPrompt(message) : botApiPrompt(message, receivedAt), {
        threadId, automationSource: "api", unattended: true, userMessage,
        onSettled: (outcome) => { settled = outcome; markRunning(botId, threadId!, false); },
        onDispatchError: (message) => { dispatchError = message; markRunning(botId, threadId!, false); },
      });
    } catch (error) {
      markRunning(botId, threadId, false);
      if (opened) deps.discard?.(botId, threadId);
      const capped = z.object({ code: z.literal("spend_cap"), message: z.string(), resetsAt: z.number().optional() }).safeParse(error);
      if (capped.success) throw Object.assign(new Error(capped.data.resetsAt === undefined ? CAPPED : `${CAPPED} Try again after ${new Date(capped.data.resetsAt).toISOString()}.`), { status: 429, forCaller: true, detail: capped.data.message, retryAt: capped.data.resetsAt });
      const busy = z.object({ code: z.enum(["thread_busy", "thread_limit"]) }).safeParse(error).success;
      fail(busy ? 409 : 502, busy ? BUSY : COULD_NOT_ANSWER, error instanceof Error ? error.message : String(error));
    }
    turnStarted();
    onProgress?.({ type: "started", thread: threadId });
    const deadline = Date.now() + (call.wait === undefined ? waitMs : call.wait * 1000);
    let lastWorkingAt = 0;
    for (;;) {
      if (dispatchError !== undefined) fail(502, COULD_NOT_ANSWER, dispatchError);
      if (settled) break;
      if (pendingCard(after())) return { status: 202, body: { thread: threadId, status: "needs_approval" } };
      if (Date.now() >= deadline) return { status: 202, body: { thread: threadId, status: "working" } };
      if (onProgress && Date.now() - lastWorkingAt >= STREAM_WORKING_MS) {
        lastWorkingAt = Date.now();
        onProgress({ type: "working", thread: threadId, elapsedMs: Date.now() - receivedAt });
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    if (pendingCard(after())) return { status: 202, body: { thread: threadId, status: "needs_approval" } };
    if (!settled.ok) fail(502, COULD_NOT_ANSWER, settled.text);
    return { status: 200, body: { reply: replyText(after()), thread: threadId } };
  }

  /** Retry, pressed in the app, on a line a caller sent: the same words go again as the caller's, framed, fenced and counted
   * as the call was, so the thread stays the API's and a status read reports the retried turn. Null for any other line,
   * which the app retries as an ordinary edit. */
  async function retry(botId: string, threadId: string, source: Message, sendId?: string): Promise<Message | null> {
    const store = deps.store;
    const task = store.taskByThread(botId, threadId);
    if (source.via !== "api" || source.role !== "user" || typeof source.text !== "string" || task?.botApi !== true) return null;
    // Never upgraded: a thread opened as the owner's work runs as theirs only while the key still acts as the owner.
    const owned = task.botApiAsOwner === true && asOwner(botId);
    const message = source.text.trim();
    const leafBefore = store.activeLeaf(threadId), rewoundBefore = task.rewound;
    const userMessage = store.branchMessage(threadId, source.id, message, sendId, undefined, undefined, { via: "api", ...(owned ? { apiAsOwner: true as const } : {}) });
    if (!userMessage) return null;
    store.patchTask(botId, threadId, { rewound: true });
    markRunning(botId, threadId, true);
    try {
      await deps.startTurn(botId, owned ? botApiOwnerPrompt(message) : botApiPrompt(message, source.at), {
        threadId, automationSource: "api", unattended: true, userMessage,
        onSettled: () => markRunning(botId, threadId, false),
        onDispatchError: () => markRunning(botId, threadId, false),
      });
    } catch (error) {
      // A turn that never started leaves the conversation on the branch the person was reading. The line stays, as a
      // refused call's does, so a status read answers it with no reply.
      markRunning(botId, threadId, false);
      if (leafBefore) store.setActiveLeaf(threadId, leafBefore);
      store.patchTask(botId, threadId, { rewound: rewoundBefore });
      throw error;
    }
    return userMessage;
  }

  const door: IngressDoor = async (req, res, url) => {
    const match = PUBLIC_PATH.exec(url.pathname);
    const extendedMatch = !match ? /^\/hooks\/api\/(?:bots\/([\w-]{1,128})(?:\/|$))?/.exec(url.pathname) : null;
    if (!match && !extendedMatch) return false;
    const botId = match?.[1] ?? extendedMatch?.[1];
    if (match && req.method !== "POST" && req.method !== "GET") { json(res, 405, { error: "The Bot API takes POST and GET" }); return true; }
    let claim: (() => void) | undefined;
    try {
      claim = deps.claimRequest?.();
    } catch (error) {
      json(res, statusOf(error), { error: error instanceof Error ? error.message : "Try again soon" });
      return true;
    }
    // A call can wait minutes for its reply: the claim that holds off maintenance ends once the turn has started.
    const release = () => { claim?.(); claim = undefined; };
    try {
      if (!isAllowedIp(req.socket.remoteAddress, deps.allowlist?.() ?? [])) {
        if (botId) manager.recordRefused(botId, 403, "This address is not on the Bot API allowlist");
        json(res, 403, { error: "This address is not on the Bot API allowlist" });
        return true;
      }
      const secret = bearerSecret(req);
      if (extendedMatch) {
        // The key names the caller, not the bot in the path: any key its owner
        // marked as acting for them opens every alias, for any bot. A valid
        // key without the mark is a 403; no such key is a 401.
        const keyBot = deps.store.bots.find((bot) => manager.enabled(bot.id) && manager.authorize(bot.id, secret));
        if (!keyBot) {
          json(res, 401, { error: "Invalid key" });
          return true;
        }
        if (!asOwner(keyBot.id)) {
          manager.recordRefused(keyBot.id, 403, "Only a key acting as the owner may use this route");
          json(res, 403, { error: "Only a key acting as the owner may use this route" });
          return true;
        }
        if (!included()) {
          json(res, 403, { error: BOT_API_UPGRADE });
          return true;
        }
        if (!await extended(req, res, url)) json(res, 404, { error: "Unknown Bot API endpoint" });
        return true;
      }
      if (botId !== undefined) {
        if (!manager.enabled(botId) || !deps.store.bot(botId)) {
          if (deps.store.bot(botId)) manager.recordRefused(botId, 403, "The Bot API is off for this bot");
          json(res, 403, { error: "The Bot API is off for this bot" });
          return true;
        }
        if (!manager.authorize(botId, secret)) {
          manager.recordRefused(botId, 401, "Invalid key");
          json(res, 401, { error: "Invalid key" });
          return true;
        }
      }
      if (!included()) {
        if (botId) manager.recordRefused(botId, 403, BOT_API_UPGRADE);
        json(res, 403, { error: BOT_API_UPGRADE });
        return true;
      }
      const keyAsOwner = botId !== undefined ? asOwner(botId) : true;
      if (botId === undefined) {
        json(res, 404, { error: "no such bot" });
        return true;
      }
      // A key acting as the owner opens threads that run unconfined; a thread it continues that was opened fenced still
      // runs confined, and an AI that can't be is refused when its turn starts.
      if (!keyAsOwner && !deps.canConfine(botId)) {
        manager.recordRefused(botId, 403, CANNOT_CONFINE);
        json(res, 403, { error: CANNOT_CONFINE });
        return true;
      }
      if (req.method === "GET") {
        const threadId = url.searchParams.get("thread") ?? "";
        const task = /^[\w-]{1,128}$/.test(threadId) ? deps.store.taskByThread(botId, threadId) : undefined;
        if (!task || task.botApi !== true) { json(res, 404, { error: "no such thread" }); return true; }
        if (url.searchParams.get("stream") === "1") {
          // Follows a thread the caller already opened: the same states as a
          // status read, as events, until the turn settles or the caller goes.
          openSse(res);
          let closed = false;
          res.on("close", () => { closed = true; });
          const startedAt = Date.now();
          let lastWorkingAt = 0;
          for (;;) {
            if (closed || res.writableEnded) break;
            const state = threadState(botId, threadId);
            if ("reply" in state) { writeSse(res, { type: "reply", thread: threadId, reply: state.reply }); break; }
            if (state.status === "needs_approval") { writeSse(res, { type: "needs_approval", thread: threadId }); break; }
            if (Date.now() - startedAt >= BOT_API_STREAM_FOLLOW_MS) { writeSse(res, { type: "still_working", thread: threadId }); break; }
            if (Date.now() - lastWorkingAt >= STREAM_WORKING_MS) {
              lastWorkingAt = Date.now();
              writeSse(res, { type: "working", thread: threadId, elapsedMs: Date.now() - startedAt });
            }
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
          }
          res.end();
          return true;
        }
        const state = threadState(botId, threadId);
        json(res, "reply" in state ? 200 : 202, state);
        return true;
      }
      let call: z.output<typeof callSchema>;
      try {
        const raw = await readRawBody(req);
        const contentType = header(req, "content-type")?.toLowerCase() ?? "";
        if (!contentType.includes("json")) fail(415, "Send JSON: Content-Type: application/json");
        const parsed = callSchema.safeParse(parseJson(raw));
        if (!parsed.success) fail(400, schemaIssue(parsed.error, "Send {\"message\": \"…\"}"));
        call = parsed.data;
      } catch (error) {
        const status = statusOf(error) === 500 ? 400 : statusOf(error);
        const message = statusOf(error) === 500 ? "The body isn't valid JSON" : callerWords(error) === COULD_NOT_ANSWER && error instanceof Error ? error.message : callerWords(error);
        manager.record(botId, { outcome: "rejected", statusCode: status, reason: message });
        json(res, status, { error: message });
        return true;
      }
      if (!manager.admit(botId)) {
        manager.record(botId, { outcome: "rejected", statusCode: 429, reason: "Rate limit exceeded", preview: call.message });
        json(res, 429, { error: "Too many calls: this key takes 10 a minute" });
        return true;
      }
      if (pendingFor(botId) >= BOT_API_MAX_PENDING) {
        manager.record(botId, { outcome: "rejected", statusCode: 409, reason: "The bot is busy", preview: call.message });
        json(res, 409, { error: `The bot is busy: ${BOT_API_MAX_PENDING} calls are still being answered` });
        return true;
      }
      // DM pairing: a new thread from an unknown sender is held, not answered. The sender gets their pairing code as
      // the reply — the bridge relays it — and the message is dropped: they write again once approved. A thread that
      // already exists keeps what it was opened as, so pairing switched on later never locks the owner out of one.
      if (call.thread === undefined && pairing.enabled(botId)) {
        const sender = call.sender;
        if (!sender) {
          manager.recordRefused(botId, 403, "Pairing is on: no sender");
          json(res, 403, { error: "Pairing is on for this bot: say who is writing (sender.channel and sender.id)." });
          return true;
        }
        if (!pairing.isPaired(botId, sender.channel, sender.id)) {
          // The wire names the sender `id`; the pairing store names it `senderId`.
          const request = pairing.requestCode(botId, { channel: sender.channel, senderId: sender.id, label: sender.label });
          if (!request) {
            manager.recordRefused(botId, 403, "Pairing requests are full");
            json(res, 403, { error: "This bot has too many pairing requests waiting. Try again later." });
            return true;
          }
          // A pairing reply has no thread: no turn started, nothing to continue. The sender writes again as a fresh
          // call once approved.
          json(res, 200, { reply: pairingMessage(request.code), thread: "" });
          return true;
        }
      }
      if (call.stream === true) {
        // The headers go out before the turn settles, so a failure after this
        // point is an `error` event, not an HTTP error: auth, rate limit and
        // validation above still answer in plain JSON.
        openSse(res);
        let closed = false;
        res.on("close", () => { closed = true; });
        const emit = (event: BotApiStreamEvent): void => {
          if (!closed && !res.writableEnded) writeSse(res, event);
        };
        try {
          const answer = await runCall(botId, call, release, keyAsOwner, emit);
          manager.record(botId, { outcome: "accepted", statusCode: answer.status, threadId: answer.body.thread, preview: call.message,
            ...(deps.store.taskByThread(botId, answer.body.thread)?.botApiAsOwner ? { asOwner: true as const } : {}),
            reason: "reply" in answer.body ? "Replied" : answer.body.status === "needs_approval" ? "Stopped at an approval" : "Still working" });
          emit("reply" in answer.body
            ? { type: "reply", thread: answer.body.thread, reply: answer.body.reply }
            : answer.body.status === "needs_approval"
              ? { type: "needs_approval", thread: answer.body.thread }
              : { type: "still_working", thread: answer.body.thread });
        } catch (error) {
          manager.record(botId, { outcome: "rejected", statusCode: statusOf(error), reason: detailOf(error), preview: call.message });
          emit({ type: "error", ...(call.thread ? { thread: call.thread } : {}), error: callerWords(error) });
        }
        res.end();
        return true;
      }
      try {
        const answer = await runCall(botId, call, release, keyAsOwner);
        manager.record(botId, { outcome: "accepted", statusCode: answer.status, threadId: answer.body.thread, preview: call.message,
          ...(deps.store.taskByThread(botId, answer.body.thread)?.botApiAsOwner ? { asOwner: true as const } : {}),
          reason: "reply" in answer.body ? "Replied" : answer.body.status === "needs_approval" ? "Stopped at an approval" : "Still working" });
        json(res, answer.status, answer.body);
      } catch (error) {
        manager.record(botId, { outcome: "rejected", statusCode: statusOf(error), reason: detailOf(error), preview: call.message });
        const retryAt = z.object({ retryAt: z.number() }).safeParse(error).data?.retryAt;
        if (retryAt !== undefined) res.setHeader("retry-after", String(Math.max(1, Math.ceil((retryAt - Date.now()) / 1000))));
        json(res, statusOf(error), { error: callerWords(error) });
      }
      return true;
    } finally {
      release();
    }
  };

  /** What callers sent is for the people who manage the key, not everyone who can see the bot. */
  const ownerRefusal = (auth: RequestAuth) => deps.actsAsOwner?.refusal(auth) ?? (deps.actsAsOwner ? null : ACTS_AS_OWNER_NEVER);
  /** `actsAsOwner` is what the key does now: marked, and allowed on this server. `mayActAsOwner`: this person may change it. */
  const view = (botId: string, auth: RequestAuth): BotApiStatus & { included: boolean; canTakeCalls: boolean; url: string; canManage: boolean; mayActAsOwner: boolean; calls: BotApiAttempt[]; pairing: { enabled: boolean; pending: PairingRequest[]; senders: PairedSender[] } } => {
    const canManage = deps.manageRefusal(auth, botId) === null;
    return { included: included(), canTakeCalls: asOwner(botId) || deps.canConfine(botId), ...manager.status(botId), actsAsOwner: asOwner(botId), url: botApiEndpoint(deps.hooksBaseUrl(), botId), canManage,
      mayActAsOwner: canManage && ownerRefusal(auth) === null, calls: canManage ? manager.callsSinceOn(botId).slice(-10).reverse() : [],
      pairing: { enabled: pairing.enabled(botId), pending: canManage ? pairing.listPending(botId) : [], senders: canManage ? pairing.listPaired(botId) : [] } };
  };

  const routes: RouteHandler = async ({ req, res, path, method, auth, json: answer, readBody }) => {
    const match = APP_PATH.exec(path);
    if (!match) return PASS;
    const botId = match[1]!;
    const bot = deps.store.bot(botId);
    if (!bot) return answer(res, 404, { error: "no such bot" });
    if (method === "GET" && !match[2]) return answer(res, 200, view(botId, auth));
    if (method !== "POST") return PASS;
    const refusal = deps.manageRefusal(auth, botId);
    if (refusal) return answer(res, 403, { error: refusal });
    const target = { kind: "bot", id: bot.id, name: bot.name };
    try {
      if (match[2] === "acts-as-owner") {
        const parsed = switchSchema.safeParse(await readBody(req));
        if (!parsed.success) return answer(res, 400, { error: schemaIssue(parsed.error, "Send {\"enabled\": true | false}") });
        // Switching it off is always allowed to whoever manages the key; switching it on only to the owner, where allowed.
        const refused = parsed.data.enabled ? ownerRefusal(auth) : null;
        if (refused) return answer(res, 403, { error: refused });
        if (!manager.enabled(botId)) return answer(res, 409, { error: "The Bot API is off for this bot" });
        if (manager.actsAsOwner(botId) !== parsed.data.enabled) {
          manager.setActsAsOwner(botId, parsed.data.enabled);
          deps.record?.(auth, { category: "bot-api", action: parsed.data.enabled ? "bot-api.acts-as-owner.on" : "bot-api.acts-as-owner.off", target });
        }
        return answer(res, 200, view(botId, auth));
      }
      if (match[2] === "pairing") {
        const parsed = switchSchema.safeParse(await readBody(req));
        if (!parsed.success) return answer(res, 400, { error: schemaIssue(parsed.error, "Send {\"enabled\": true | false}") });
        pairing.setEnabled(botId, parsed.data.enabled);
        deps.record?.(auth, { category: "bot-api", action: parsed.data.enabled ? "bot-api.pairing.on" : "bot-api.pairing.off", target });
        return answer(res, 200, view(botId, auth));
      }
      if (match[2] === "pairing/approve") {
        const parsed = z.object({ code: z.string().min(1).max(32) }).safeParse(await readBody(req));
        if (!parsed.success) return answer(res, 400, { error: schemaIssue(parsed.error, "Send {\"code\": \"ABCDEFGH\"}") });
        const paired = pairing.approve(botId, parsed.data.code);
        if (!paired) return answer(res, 404, { error: "No pairing request with that code" });
        deps.record?.(auth, { category: "bot-api", action: "bot-api.pairing.approve", target });
        return answer(res, 200, { paired, ...view(botId, auth) });
      }
      if (match[2] === "pairing/revoke") {
        const parsed = z.object({ channel: z.string().regex(/^[a-z0-9-]{1,32}$/), senderId: z.string().regex(/^[\w-]{1,128}$/) }).safeParse(await readBody(req));
        if (!parsed.success) return answer(res, 400, { error: schemaIssue(parsed.error, "Send {\"channel\": \"telegram\", \"senderId\": \"123\"}") });
        if (!pairing.revoke(botId, parsed.data.channel, parsed.data.senderId)) return answer(res, 404, { error: "No paired sender with that id" });
        deps.record?.(auth, { category: "bot-api", action: "bot-api.pairing.revoke", target });
        return answer(res, 200, view(botId, auth));
      }
      if (match[2] === "new-key") {
        if (!included()) return answer(res, 403, { error: BOT_API_UPGRADE, upgrade: true });
        if (!manager.enabled(botId)) return answer(res, 409, { error: "The Bot API is off for this bot" });
        const wasOwner = manager.actsAsOwner(botId);
        const minted = manager.enable(botId, minter(auth));
        deps.record?.(auth, { category: "bot-api", action: "bot-api.new-key", target });
        // A new key starts without the mark: say so in Activity, as switching it off by hand would.
        if (wasOwner) deps.record?.(auth, { category: "bot-api", action: "bot-api.acts-as-owner.off", target });
        return answer(res, 200, { key: minted.key, ...view(botId, auth) });
      }
      const parsed = switchSchema.safeParse(await readBody(req));
      if (!parsed.success) return answer(res, 400, { error: schemaIssue(parsed.error, "Send {\"enabled\": true | false}") });
      if (parsed.data.enabled) {
        // Already on keeps its key: only New key replaces one an app may be using.
        if (!included()) return answer(res, 403, { error: BOT_API_UPGRADE, upgrade: true });
        if (manager.enabled(botId)) return answer(res, 200, view(botId, auth));
        const minted = manager.enable(botId, minter(auth));
        deps.record?.(auth, { category: "bot-api", action: "bot-api.on", target });
        return answer(res, 200, { key: minted.key, ...view(botId, auth) });
      }
      const wasOwner = manager.actsAsOwner(botId);
      if (manager.disable(botId)) {
        deps.record?.(auth, { category: "bot-api", action: "bot-api.off", target });
        if (wasOwner) deps.record?.(auth, { category: "bot-api", action: "bot-api.acts-as-owner.off", target });
      }
      return answer(res, 200, view(botId, auth));
    } catch (error) {
      return answer(res, statusOf(error), { error: error instanceof Error ? error.message : String(error) });
    }
  };

  return { manager, door, routes, retry };
}
