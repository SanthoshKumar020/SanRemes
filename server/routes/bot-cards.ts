// PATCH /api/bots/:id/cards/:cardId, GET /api/bots/:id/requests/:sendId
// (+ /interrupt), and the connector-card authorize/status/resume/dismiss
// calls: answering a card in place, and stopping a request by its exact
// snapshot.
import { z } from "zod";

import type { CardAnswerer, ResolvedSender, WireMessage } from "../../shared/wire.ts";
import type * as Composio from "../composio.ts";
import type { AppConfig } from "../config.ts";
import { assertRequestTarget, requestConflict } from "../guarded-requests.ts";
import { isMcpSignInCard, type createMcpSignInCards } from "../host/mcp-sign-in-cards.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { BotRecord, Store } from "../store.ts";
import { refusalText } from "../user-errors.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface GuardedRequestSnapshot {
  messageId: string;
  activeLeafId: string | null;
  activeTurnId: string | null;
  executionId: string | null;
  phase: string;
}

export interface BotCardRouteDeps {
  store: Pick<Store, "messagesFor" | "patchMessage">;
  requestedTaskBot(botId: string, rawThreadId: unknown): BotRecord;
  cloudHome: boolean;
  cloudCardRefusal(auth: RequestAuth & { kind: "session" }): string | null;
  cardAnswerer(auth: RequestAuth): CardAnswerer;
  guardedSnapshot(botId: string, threadId: string, sendId: string): GuardedRequestSnapshot;
  directOwner(threadId: string): { messageId?: string; stopped?: boolean } | undefined;
  stopRefusal(auth: RequestAuth, threadId: string): string | null;
  stoppedByPerson(threadId: string): void;
  senderFor(auth: RequestAuth): ResolvedSender | undefined;
  stopTurn(threadId: string, by: ResolvedSender | undefined): void;
  freeStopping(botId: string, threadId: string): () => void;
  interruptThread(botId: string, threadId: string): Promise<void>;
  connectorMessage(botId: string, threadId: string, messageId: string): WireMessage | null;
  mcpSignInCards: Pick<ReturnType<typeof createMcpSignInCards>, "route">;
  cfg: AppConfig;
  composio: Pick<typeof Composio, "authorizeService" | "connectionStatus" | "normalizeAccountAlias">;
  appRefusal(slug: string): string | undefined;
  noteConnection(change: "added" | "removed"): void;
  connectionAdded(slug: string, email: string | null): void;
  settleCard(slug: string, alias?: string): void;
  maybeResume(threadId: string, resumeKey: string): boolean;
  releaseCard(threadId: string, messageId: string, reason: string): void;
}

export function createBotCardRoutes(deps: BotCardRouteDeps): RouteHandler {
  return async ({ req, res, url, path, method, auth, json, readBody }) => {
    let m = path.match(/^\/api\/bots\/([\w-]+)\/cards\/([\w-]+)$/);
    if (m && method === "PATCH") {
      const body = await readBody(req);
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return json(res, 400, { error: "body must be a JSON object" });
      }
      const bot = deps.requestedTaskBot(m[1], body.threadId);
      const existing = deps.store.messagesFor(bot.threadId).find((msg) => msg.id === m![2]);
      if (!existing?.card) return json(res, 404, { error: "no such card" });
      if (existing.card.requestId) {
        return json(res, 409, { error: "request cards must be answered through the approval endpoint" });
      }
      const cloudRefusal = deps.cloudHome && body.answered !== undefined && auth.kind === "session" ? deps.cloudCardRefusal(auth) : null;
      if (cloudRefusal) return json(res, 403, refusalText(cloudRefusal));
      if (Object.keys(body).some((key) => key !== "answered" && key !== "dismissed" && key !== "threadId")) {
        return json(res, 400, { error: "only answered and dismissed may be changed" });
      }
      if (body.answered !== undefined && typeof body.answered !== "string") {
        return json(res, 400, { error: "answered must be a string" });
      }
      if (body.dismissed !== undefined && typeof body.dismissed !== "boolean") {
        return json(res, 400, { error: "dismissed must be true or false" });
      }
      const patched = deps.store.patchMessage(bot.threadId, m[2], {
        card: {
          ...existing.card,
          ...(body.answered !== undefined ? { answered: body.answered } : {}),
          ...(body.dismissed !== undefined ? { dismissed: body.dismissed } : {}),
          ...(body.answered !== undefined ? { answeredBy: deps.cardAnswerer(auth) } : {}),
        },
      });
      return json(res, 200, { message: patched });
    }
    m = path.match(/^\/api\/bots\/([\w-]+)\/requests\/([A-Za-z0-9_-]{16,80})(\/interrupt)?$/);
    if (m && ((method === "GET" && !m[3]) || (method === "POST" && m[3]))) {
      const body = method === "GET" ? { threadId: url.searchParams.get("threadId") } : await readBody(req);
      const id = z.string().regex(/^[\w-]+$/);
      const parsed = (method === "GET" ? z.object({ threadId: id }).strict() : z.object({
        threadId: id, messageId: id, expectedActiveLeafId: id.nullable(),
        expectedTurnId: z.string().min(1).max(200).nullable(), expectedExecutionId: id.nullable(),
      }).strict()).safeParse(body);
      if (!parsed.success) return json(res, 400, { error: "A pinned thread and exact request snapshot are required" });
      const threadId = parsed.data.threadId;
      const snapshot = deps.guardedSnapshot(m[1], threadId, m[2]);
      res.setHeader("cache-control", "private, no-store");
      if (method === "GET") return json(res, 200, snapshot);
      assertRequestTarget(snapshot, body);
      const owner = deps.directOwner(threadId);
      if (snapshot.phase === "untracked" || !owner || owner.messageId !== snapshot.messageId) {
        return json(res, 409, { error: "This continuation cannot be safely stopped from this interface", code: "guarded_request_untracked" });
      }
      if (snapshot.phase === "settled") throw requestConflict("This request has already settled"); const notYours = deps.stopRefusal(auth, threadId); if (notYours) return json(res, 403, { error: notYours, code: "stop_not_yours" });
      // No await between comparing the exact lease and revoking it.
      owner.stopped = true;
      deps.stoppedByPerson(threadId); deps.stopTurn(threadId, deps.senderFor(auth));
      const free = deps.freeStopping(m[1], threadId); await deps.interruptThread(m[1], threadId); free();
      return json(res, 200, { ok: true, outcome: "stopped" });
    }

    // The browser auth URL goes only to this local UI and is never stored in the transcript.
    m = path.match(/^\/api\/bots\/([\w-]+)\/connector-cards\/([\w-]+)\/(authorize|status|resume|dismiss)$/);
    if (m) {
      const body = method === "POST" ? await readBody(req) : {};
      const threadId = String(method === "GET" ? url.searchParams.get("threadId") ?? "" : body.threadId ?? "");
      const message = deps.connectorMessage(m[1], threadId, m[2]);
      if (!message?.connector) return json(res, 404, { error: "no such connection request" });
      if (isMcpSignInCard(message)) {
        res.setHeader("Cache-Control", "no-store");
        const answer = await deps.mcpSignInCards.route(m[3], method, { auth, req, threadId, message });
        return json(res, answer.status, answer.body);
      }
      const connector = message.connector;
      // Members reach authorize for an MCP server's Sign in card; connecting an app stays an admin's.
      if (m[3] === "authorize" && !auth.scopes.includes("admin")) return json(res, 403, { error: "forbidden: this session lacks the admin scope" });
      if (m[3] === "authorize" && method === "POST") { const refused = deps.appRefusal(connector.slug); if (refused) return json(res, 403, { error: refused, code: "managed_policy" });
        const alias = deps.composio.normalizeAccountAlias(typeof body.alias === "string" ? body.alias : undefined) ?? connector.alias;
        deps.store.patchMessage(threadId, message.id, { connector: { ...connector, alias, status: "authorizing", error: undefined, dismissed: false } });
        try {
          const started = await deps.composio.authorizeService(deps.cfg, connector.slug, alias); deps.noteConnection("added"); deps.connectionAdded(connector.slug, auth.kind === "session" ? auth.session.email ?? null : null); return json(res, 200, started);
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          deps.store.patchMessage(threadId, message.id, {
            connector: { ...connector, status: "failed", error: detail.slice(0, 180) },
          });
          throw error;
        }
      }
      if (m[3] === "status" && method === "GET") {
        const service = (await deps.composio.connectionStatus(deps.cfg, [connector.slug]))[connector.slug];
        // A different active account must never complete a second-account card; missing alias metadata stays pending.
        const account = connector.alias
          ? service?.accounts?.find((item) => item.alias?.trim().toLowerCase() === connector.alias!.toLowerCase())
          : undefined;
        const state = connector.alias ? {
          connected: /^active$/i.test(account?.status ?? ""),
          pending: /^(initiated|initializing|pending)$/i.test(account?.status ?? ""),
          status: account?.status ?? "not_connected",
        } : service;
        const failed = /failed|expired|revoked|error/i.test(state?.status ?? "");
        const next = {
          ...connector,
          status: state?.connected ? ("connected" as const) : failed ? ("failed" as const) : ("authorizing" as const),
          error: failed ? `Connection ${state?.status ?? "failed"}` : undefined,
        };
        deps.store.patchMessage(threadId, message.id, { connector: next });
        if (state?.connected) { deps.maybeResume(threadId, connector.resumeKey); deps.settleCard(connector.slug, connector.alias); }
        return json(res, 200, { connected: Boolean(state?.connected), pending: Boolean(state?.pending), status: state?.status });
      }
      if (m[3] === "resume" && method === "POST") {
        const resumed = deps.maybeResume(threadId, connector.resumeKey);
        return resumed
          ? json(res, 200, { resumed: true })
          : json(res, 409, { error: "finish connecting every requested app first" });
      }
      if (m[3] === "dismiss" && method === "POST") {
        deps.store.patchMessage(threadId, message.id, { connector: { ...connector, dismissed: true } });
        deps.releaseCard(threadId, message.id, "The connection request was dismissed");
        return json(res, 200, { dismissed: true });
      }
      return json(res, 405, { error: "method not allowed" });
    }
    return PASS;
  };
}
