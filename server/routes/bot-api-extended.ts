// The Bot API's owner-key aliases on the webhook receiver: the desktop app's
// routes, replayed for a key its owner marked as acting for them. A fenced key
// never reaches this door (bot-api-host.ts answers 403 first). New routes here
// are thin: they scan the store, reshape a body, or serve a generated file,
// and hand everything else to the desktop handlers in ROUTES.
import { createReadStream, readdirSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, relative, resolve } from "node:path";
import { z } from "zod";

import { ATTACHMENTS_DIR, IMAGE_MAX_BYTES } from "../attachments.ts";
import { botFolder } from "../bot-folder.ts";
import * as composio from "../composio.ts";
import { DATA_DIR, loadConfig, type AppConfig } from "../config.ts";
import { readBody as readHarnessBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { RecipeStore } from "../saved-steps/store.ts";
import type { JsonValue } from "../schema.ts";
import type { Store } from "../store.ts";
import { needsYouNow } from "../today.ts";
import { describeImage, downloadModel, smolVlm2Status } from "../vision/smolvlm2.ts";
import { json } from "../webhook-ingress.ts";
import { workspaceDir } from "../workspace.ts";
import { dispatchRoutes, ROUTES, type RouteContext } from "./table.ts";
import type { NeedsYouItem } from "../../shared/today.ts";

export interface BotApiExtendedDoorDeps {
  store: Pick<Store, "bot" | "bots" | "groups" | "tasks" | "taskByThread" | "messagesFor">;
  config?: () => AppConfig;
  dataDir?: string;
  vision?: {
    describeImage: typeof describeImage;
    downloadModel: typeof downloadModel;
    smolVlm2Status: typeof smolVlm2Status;
  };
}

const OWNER_AUTH: RequestAuth = { kind: "loopback", scopes: ["admin"] };
const BOT_ID = /^[\w-]{1,128}$/;
const REQUEST_ID = /^[\w-]{1,128}$/;
const FILE_NAME = /^[\w.-]{1,128}$/;
const MAX_ARTIFACTS = 200;
const MAX_ARTIFACT_DEPTH = 4;

const answer: RouteContext["json"] = (res, status, body) => send(res, status, body as JsonValue);

/** The webhook receiver's JSON writer, for bodies richer than its JsonValue type spells out. */
const send = (res: ServerResponse, status: number, body: unknown): void => json(res, status, body as JsonValue);

const statusOf = (error: unknown): number =>
  z.object({ status: z.number().int() }).safeParse(error).data?.status ?? 500;

const mimeFor = (name: string): string => {
  switch (extname(name).toLowerCase()) {
    case ".png": return "image/png";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    case ".gif": return "image/gif";
    case ".webp": return "image/webp";
    case ".svg": return "image/svg+xml";
    case ".mp4": return "video/mp4";
    case ".pdf": return "application/pdf";
    case ".txt":
    case ".md": return "text/plain; charset=utf-8";
    case ".json": return "application/json";
    case ".csv": return "text/csv; charset=utf-8";
    case ".html": return "text/html; charset=utf-8";
    default: return "application/octet-stream";
  }
};

interface ApprovalCard {
  threadId: string;
  requestId: string;
  botId: string;
  botName: string;
  title: string;
  subtitle: string;
  tool?: string;
  requestType?: "permission" | "question";
  options?: string[];
}

const DUPLICATE_SETTINGS = [
  "soul", "approvalMode", "computer", "composio", "browser", "browserProfile", "mcpServers", "toolScope",
  "color", "mascotExpression", "mascotBody", "mascotFaceColor", "mascotBodyColor", "mascotMaterial",
  "helperModel", "voiceNotes", "autoStartVps", "cloudBackend", "cwd", "chiefOfStaff", "managedSections",
  "alwaysAllow", "parkDirectMessages",
] as const;

export function createBotApiExtendedDoor(deps: BotApiExtendedDoorDeps) {
  const store = deps.store;
  const config = deps.config ?? loadConfig;
  const dataDir = deps.dataDir ?? DATA_DIR;
  const vision = deps.vision ?? { describeImage, downloadModel, smolVlm2Status };

  async function replay(
    req: IncomingMessage, res: ServerResponse, url: URL, path: string, method: string,
    bodyOverride?: unknown,
  ): Promise<boolean> {
    const rewritten = new URL(url.toString());
    rewritten.pathname = path;
    const readBody = (bodyOverride === undefined
      ? readHarnessBody
      : (async () => bodyOverride)) as RouteContext["readBody"];
    return dispatchRoutes(ROUTES, { req, res, url: rewritten, path, method, auth: OWNER_AUTH, json: answer, readBody });
  }

  /** The same replay, but the body comes back here instead of to the caller:
   * the door reshapes it (a bot only ever sees its own companies) before
   * answering. Only routes that answer through `json` may use this. */
  async function replayJson(
    req: IncomingMessage, url: URL, path: string, method: string,
  ): Promise<{ status: number; body: unknown } | null> {
    const rewritten = new URL(url.toString());
    rewritten.pathname = path;
    let captured: { status: number; body: unknown } | null = null;
    const handled = await dispatchRoutes(ROUTES, {
      req,
      res: { headersSent: false, writableEnded: false } as unknown as ServerResponse,
      url: rewritten, path, method, auth: OWNER_AUTH,
      json: ((_res, status, body) => { captured = { status, body }; }) as RouteContext["json"],
      readBody: readHarnessBody as RouteContext["readBody"],
    });
    return handled ? captured : null;
  }

  function unansweredCards(botId: string): ApprovalCard[] {
    const bot = store.bot(botId);
    if (!bot) return [];
    const cards: ApprovalCard[] = [];
    for (const task of store.tasks(botId)) {
      for (const message of store.messagesFor(task.threadId)) {
        const card = message.card;
        if (!card?.requestId || card.answered || card.dismissed) continue;
        cards.push({
          threadId: task.threadId,
          requestId: card.requestId,
          botId,
          botName: bot.name,
          title: card.title,
          subtitle: card.subtitle,
          ...(card.tool ? { tool: card.tool } : {}),
          ...(card.requestType ? { requestType: card.requestType } : {}),
          ...(card.options?.length ? { options: card.options } : {}),
        });
      }
    }
    return cards;
  }

  function scanWorkspace(botId: string): Array<{ name: string; url: string; mime: string; bytes: number; at: number }> {
    const root = workspaceDir(botId);
    const out: Array<{ name: string; url: string; mime: string; bytes: number; at: number }> = [];
    const walk = (dir: string, depth: number): void => {
      if (out.length >= MAX_ARTIFACTS || depth > MAX_ARTIFACT_DEPTH) return;
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (out.length >= MAX_ARTIFACTS) return;
        if (entry.name.startsWith(".")) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "memory") continue;
          walk(full, depth + 1);
        } else if (entry.isFile()) {
          let stat;
          try {
            stat = statSync(full);
          } catch {
            continue;
          }
          const name = relative(root, full).split("/").join("/");
          out.push({ name, url: `/hooks/api/bots/${botId}/files/${name}`, mime: mimeFor(name), bytes: stat.size, at: stat.mtimeMs });
        }
      }
    };
    walk(root, 0);
    return out;
  }

  function serveFile(res: ServerResponse, root: string, rel: string): boolean {
    const resolved = resolve(root, rel);
    if (resolved !== root && !resolved.startsWith(`${root}/`)) {
      send(res, 400, { error: "that file is outside this folder" });
      return true;
    }
    let stat;
    try {
      stat = statSync(resolved);
    } catch {
      send(res, 404, { error: "no such file" });
      return true;
    }
    if (!stat.isFile()) {
      send(res, 404, { error: "no such file" });
      return true;
    }
    res.writeHead(200, {
      "content-type": mimeFor(resolved),
      "content-length": stat.size,
      "content-disposition": `attachment; filename="${basename(resolved).replace(/["\r\n]/g, "")}"`,
      "cache-control": "no-store",
    });
    createReadStream(resolved).pipe(res);
    return true;
  }

  return async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> => {
    const method = req.method ?? "GET";
    const path = url.pathname;
    const parts = path.split("/").filter(Boolean);
    if (parts[0] !== "hooks" || parts[1] !== "api") return false;

    const botAt = (index: number): string | null => {
      const botId = parts[index];
      return botId !== undefined && BOT_ID.test(botId) && store.bot(botId) ? botId : null;
    };
    const botOr404 = (index: number): string | null => {
      const botId = parts[index];
      if (botId === undefined || !BOT_ID.test(botId)) return null;
      if (!store.bot(botId)) {
        send(res, 404, { error: "no such bot" });
        return null;
      }
      return botId;
    };
    const readJson = async (limit = 1_000_000): Promise<Record<string, unknown> | null> => {
      let body: unknown;
      try {
        body = await readHarnessBody(req, limit);
      } catch (error) {
        const status = statusOf(error) === 500 ? 400 : statusOf(error);
        send(res, status, { error: status === 413 ? "the body is too large" : "the body isn't valid JSON" });
        return null;
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        send(res, 400, { error: "send a JSON object" });
        return null;
      }
      return body as Record<string, unknown>;
    };

    // Approvals: unanswered cards scanned from the bot's threads.
    if (parts[2] === "bots" && parts[4] === "approvals" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      return send(res, 200, { approvals: unansweredCards(botId) }), true;
    }
    if (parts[2] === "bots" && parts[4] === "approvals" && method === "POST" && parts.length === 6 && REQUEST_ID.test(parts[5]!)) {
      const botId = botOr404(3);
      if (!botId) return true;
      const body = await readJson();
      if (!body) return true;
      const behavior = body.behavior === "allow" || body.behavior === "deny" || body.behavior === "answer" ? body.behavior : null;
      if (!behavior) {
        send(res, 400, { error: "behavior must be allow, deny, or answer" });
        return true;
      }
      const requestId = parts[5]!;
      // Any card that ever carried this id, answered or not: the desktop
      // route answers a settled one with 409, and only a card that never
      // existed is a 404.
      const known = store.tasks(botId).some((task) =>
        store.messagesFor(task.threadId).some((message) => message.card?.requestId === requestId));
      if (!known) {
        send(res, 404, { error: "no such approval" });
        return true;
      }
      const card = unansweredCards(botId).find((candidate) => candidate.requestId === requestId) ?? {
        threadId: store.tasks(botId).find((task) =>
          store.messagesFor(task.threadId).some((message) => message.card?.requestId === requestId))!.threadId,
      };
      return replay(req, res, url, `/api/bots/${botId}/respond`, "POST", {
        threadId: card.threadId,
        requestId,
        behavior,
        ...(typeof body.message === "string" ? { message: body.message } : {}),
        ...(body.always === true ? { always: true } : {}),
      });
    }

    // Companies: the teams this bot sits on, and one team's workspace, for
    // the VS Code extension. A bot only ever sees the companies whose roster
    // carries it; anything else is a 404, never a list of other teams.
    const companyOfBot = (companies: unknown, botId: string): Array<Record<string, unknown>> => {
      if (!Array.isArray(companies)) return [];
      return companies.filter((entry): entry is Record<string, unknown> =>
        Boolean(entry) && typeof entry === "object" && Array.isArray((entry as { bots?: unknown }).bots)
        && (entry as { bots: Array<{ botId?: unknown }> }).bots.some((seat) => seat.botId === botId));
    };
    if (parts[2] === "bots" && parts[4] === "companies" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      const listed = await replayJson(req, url, "/api/companies", "GET");
      if (!listed || listed.status !== 200) {
        send(res, listed?.status ?? 500, { error: "could not list the companies" });
        return true;
      }
      const companies = companyOfBot((listed.body as { companies?: unknown }).companies, botId);
      return send(res, 200, { companies }), true;
    }
    if (parts[2] === "bots" && parts[4] === "companies" && parts[6] === "workspace" && method === "GET" && parts.length === 7) {
      const botId = botOr404(3);
      if (!botId) return true;
      const companyId = parts[5]!;
      if (!/^[\w-]{1,128}$/.test(companyId)) {
        send(res, 404, { error: "no such company" });
        return true;
      }
      const listed = await replayJson(req, url, "/api/companies", "GET");
      const company = listed?.status === 200
        ? companyOfBot((listed.body as { companies?: unknown }).companies, botId)
          .find((entry) => entry.id === companyId)
        : undefined;
      if (!company) {
        send(res, 404, { error: "no such company" });
        return true;
      }
      const [proposals, gitStatus, activity] = await Promise.all([
        replayJson(req, url, `/api/companies/${companyId}/workspace/proposals`, "GET"),
        replayJson(req, url, `/api/companies/${companyId}/workspace/git-status`, "GET"),
        replayJson(req, url, `/api/companies/${companyId}/workspace/activity`, "GET"),
      ]);
      return send(res, 200, {
        company: { id: company.id, name: company.name, packId: company.packId, status: company.status, workspaceRoot: company.workspaceRoot ?? null },
        proposals: proposals?.status === 200 ? (proposals.body as { proposals?: unknown }).proposals ?? [] : [],
        gitStatus: gitStatus?.status === 200 ? gitStatus.body : null,
        activity: activity?.status === 200 ? (activity.body as { events?: unknown }).events ?? [] : [],
      }), true;
    }

    // Systems: list, presets, and attaching one to the bot's current thread.
    if (method === "GET" && path === "/hooks/api/systems") return replay(req, res, url, "/api/systems", method);
    if (method === "GET" && path === "/hooks/api/bot-presets") return replay(req, res, url, "/api/bot-presets", method);
    if (parts[2] === "bots" && parts[4] === "systems" && parts[5] === "attach" && method === "POST" && parts.length === 6) {
      const botId = botOr404(3);
      if (!botId) return true;
      const body = await readJson();
      if (!body) return true;
      const systemId = body.systemId === null ? null : typeof body.systemId === "string" ? body.systemId : undefined;
      if (systemId === undefined) {
        send(res, 400, { error: "systemId must be a System id or null." });
        return true;
      }
      const bot = store.bot(botId)!;
      return replay(req, res, url, "/api/systems/attach", method, { threadId: bot.threadId, systemId });
    }

    // Needs You: the desktop's list for this bot, plus its pending-approval cards.
    if (parts[2] === "bots" && parts[4] === "needs-you" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      const items = needsYouNow(
        { bots: store.bots, groups: store.groups, routines: null, parked: [], engines: [] },
        { admin: true, thread: () => true, routine: () => true },
      ).filter((item) => ("botId" in item ? item.botId === botId : item.botIds.includes(botId)));
      const seenThreads = new Set(items.filter((item) => item.kind === "question").map((item) => item.threadId));
      const appended: NeedsYouItem[] = unansweredCards(botId)
        .filter((card) => !seenThreads.has(card.threadId))
        .map((card) => ({
          kind: "question" as const,
          id: `approval:${card.requestId}`,
          at: Date.now(),
          botId,
          threadId: card.threadId,
          text: card.subtitle || card.title,
        }));
      return send(res, 200, { items: [...items, ...appended] }), true;
    }

    // Connected apps: catalog, connected list, and the browser authorization link.
    if (method === "GET" && path === "/hooks/api/connectors/connected") return replay(req, res, url, "/api/connectors/connected", method);
    if (method === "GET" && path === "/hooks/api/connectors/catalog") return replay(req, res, url, "/api/connectors/catalog", method);
    if (parts[2] === "bots" && parts[4] === "apps" && parts[6] === "authorize" && method === "POST" && parts.length === 7) {
      const botId = botOr404(3);
      if (!botId) return true;
      const slug = parts[5]!;
      if (!/^[\w-]{1,64}$/.test(slug)) {
        send(res, 400, { error: "no such app" });
        return true;
      }
      const body = await readJson();
      if (!body) return true;
      try {
        const started = await composio.authorizeService(config(), slug, typeof body.alias === "string" ? body.alias : undefined);
        return send(res, 200, started), true;
      } catch (error) {
        const status = statusOf(error) === 500 ? 502 : statusOf(error);
        return send(res, status, { error: error instanceof Error ? error.message : "that app could not be authorized" }), true;
      }
    }

    // Generated images and motion: status and generation replay the desktop
    // routes; the files themselves are served from the data folders they land in.
    if (parts[2] === "bots" && parts[4] === "images" && parts[5] === "status" && method === "GET" && parts.length === 6) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      return replay(req, res, url, "/api/admin/image", method);
    }
    if (parts[2] === "bots" && parts[4] === "images" && parts[5] === "generate" && method === "POST" && parts.length === 6) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      return replay(req, res, url, "/api/admin/image/generate", method);
    }
    if (parts[2] === "bots" && parts[4] === "images" && method === "GET" && parts.length === 6 && FILE_NAME.test(parts[5]!)) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      return serveFile(res, join(dataDir, "image"), parts[5]!);
    }
    if (parts[2] === "bots" && parts[4] === "motion" && parts[5] === "status" && method === "GET" && parts.length === 6) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      return replay(req, res, url, "/api/admin/motion", method);
    }
    if (parts[2] === "bots" && parts[4] === "motion" && parts[5] === "generate" && method === "POST" && parts.length === 6) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      return replay(req, res, url, "/api/admin/motion/generate", method);
    }
    if (parts[2] === "bots" && parts[4] === "motion" && method === "GET" && parts.length === 6 && FILE_NAME.test(parts[5]!)) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      return serveFile(res, join(dataDir, "motion"), parts[5]!);
    }

    // Bot management: list, create, patch, model, delete, and duplicate.
    if (method === "GET" && path === "/hooks/api/bots") return replay(req, res, url, "/api/bots", method);
    if (method === "POST" && path === "/hooks/api/bots") return replay(req, res, url, "/api/bots", method);
    if (parts[2] === "bots" && parts[4] === "duplicate" && method === "POST" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      const source = store.bot(botId)!;
      const settings: Record<string, unknown> = {};
      for (const key of DUPLICATE_SETTINGS) {
        const value = (source as unknown as Record<string, unknown>)[key];
        if (value !== undefined) settings[key] = value;
      }
      if (settings.approvalMode === "custom") settings.approvalMode = "ask";
      return replay(req, res, url, "/api/bots", method, {
        name: `${source.name} copy`,
        useDefaults: false,
        ...(source.title ? { title: source.title } : {}),
        ...(source.description ? { description: source.description } : {}),
        ...(source.modelSelection ? { modelSelection: source.modelSelection } : {}),
        ...(source.section ? { section: source.section } : {}),
        ...(source.computer === "local" && settings.approvalMode === "auto" ? { acknowledgeLocalAuto: true } : {}),
        settings,
      });
    }
    if (parts[2] === "bots" && method === "PATCH" && parts.length === 4) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}`, method);
    }
    if (parts[2] === "bots" && parts[4] === "model" && method === "PATCH" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}/model`, method);
    }
    if (parts[2] === "bots" && method === "DELETE" && parts.length === 4) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}`, method);
    }

    // Memory and goals replay the desktop routes.
    if (parts[2] === "bots" && parts[4] === "memory" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}/memory`, method);
    }
    if (parts[2] === "bots" && parts[4] === "memory" && parts[5] === "file" && method === "GET" && parts.length === 6) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}/memory/file`, method);
    }
    if (parts[2] === "bots" && parts[4] === "goals" && (method === "GET" || method === "POST") && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}/goals`, method);
    }
    if (parts[2] === "bots" && parts[4] === "goals" && method === "PATCH" && parts.length === 6 && REQUEST_ID.test(parts[5]!)) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}/goals/${parts[5]}`, method);
    }

    // Artifacts: generated files in the bot's workspace, plus files its
    // messages attach; a workspace file downloads from this door, an attached
    // file from the desktop's message-scoped file route.
    if (parts[2] === "bots" && parts[4] === "artifacts" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      const items: Array<{ name: string; url: string; mime: string; bytes?: number; at: number }> = scanWorkspace(botId);
      const seen = new Set(items.map((item) => item.url));
      for (const task of store.tasks(botId)) {
        for (const message of store.messagesFor(task.threadId)) {
          for (const attachment of message.attachments ?? []) {
            if (attachment.kind !== "file" && attachment.kind !== "image" && attachment.kind !== "audio") continue;
            const url = `/api/threads/${task.threadId}/messages/${message.id}/file`;
            if (seen.has(url)) continue;
            seen.add(url);
            let bytes: number | undefined;
            try {
              bytes = statSync(join(ATTACHMENTS_DIR, attachment.path)).size;
            } catch {
              bytes = undefined;
            }
            items.push({
              name: "name" in attachment && attachment.name ? attachment.name : basename(attachment.path),
              url,
              mime: attachment.mime,
              ...(bytes !== undefined ? { bytes } : {}),
              at: message.at ?? Date.now(),
            });
          }
        }
      }
      return send(res, 200, { artifacts: items }), true;
    }
    if (parts[2] === "bots" && parts[4] === "files" && method === "GET" && parts.length >= 6) {
      const botId = botOr404(3);
      if (!botId) return true;
      const rel = parts.slice(5).map((part) => {
        try {
          return decodeURIComponent(part);
        } catch {
          return "";
        }
      }).join("/");
      if (!rel || rel.split("/").some((part) => part === "" || part === "." || part === "..")) {
        send(res, 400, { error: "a file path inside the bot's workspace is required" });
        return true;
      }
      return serveFile(res, workspaceDir(botId), rel);
    }

    // Cost: the desktop usage summary, grouped by channel when asked.
    if (method === "GET" && path === "/hooks/api/usage") return replay(req, res, url, "/api/usage", method);

    // Vision: describe one picture with the local model, or download the model.
    if (parts[2] === "bots" && parts[4] === "vision" && method === "POST" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      const body = await readJson(20_000_000);
      if (!body) return true;
      const base64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
      const mime = typeof body.mime === "string" ? body.mime : "";
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) {
        send(res, 400, { error: "imageBase64 must be base64" });
        return true;
      }
      if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mime)) {
        send(res, 400, { error: "mime must be an image type" });
        return true;
      }
      const bytes = Buffer.from(base64, "base64");
      if (bytes.byteLength > IMAGE_MAX_BYTES) {
        send(res, 413, { error: `image exceeds ${IMAGE_MAX_BYTES} bytes` });
        return true;
      }
      const ext = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "gif";
      const dir = await mkdtemp(join(tmpdir(), "sanremes-vision-"));
      const file = join(dir, `image.${ext}`);
      try {
        await writeFile(file, bytes);
        const result = await vision.describeImage(file, typeof body.prompt === "string" ? body.prompt : "Describe this picture in detail.");
        return send(res, 200, result), true;
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
    if (parts[2] === "bots" && parts[4] === "vision" && parts[5] === "download" && method === "POST" && parts.length === 6) {
      if (!botAt(3)) { send(res, 404, { error: "no such bot" }); return true; }
      const downloaded = await vision.downloadModel();
      if (!downloaded.ok) return send(res, 502, { ok: false, reason: downloaded.reason }), true;
      return send(res, 200, { ok: true, already: downloaded.already, bytes: downloaded.bytes }), true;
    }

    // Job Bot: list, tracker, runs, pause and resume; stop is pause.
    if (method === "GET" && path === "/hooks/api/jobs") return replay(req, res, url, "/api/jobs", method);
    if (method === "GET" && path === "/hooks/api/jobs/tracker") return replay(req, res, url, "/api/jobs/tracker", method);
    if (method === "GET" && path === "/hooks/api/jobs/runs") return replay(req, res, url, "/api/jobs/runs", method);
    if (parts[2] === "jobs" && parts[3] === "runs" && method === "GET" && parts.length === 5 && REQUEST_ID.test(parts[4]!)) {
      return replay(req, res, url, `/api/jobs/runs/${parts[4]}`, method);
    }
    if (parts[2] === "jobs" && parts[3] === "runs" && method === "POST" && parts.length === 6 &&
        REQUEST_ID.test(parts[4]!) && (parts[5] === "pause" || parts[5] === "resume" || parts[5] === "stop")) {
      return replay(req, res, url, `/api/jobs/runs/${parts[4]}/${parts[5] === "stop" ? "pause" : parts[5]}`, method);
    }

    // Computer Use: the bot's saved recipes, and the desktop frames.
    if (parts[2] === "bots" && parts[4] === "saved-steps" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      const recipes = new RecipeStore({ folder: botFolder }).list(botId);
      return send(res, 200, {
        recipes: recipes.map((recipe) => ({
          id: recipe.id,
          name: recipe.request,
          steps: recipe.steps,
          updatedAt: recipe.lastUsedAt,
        })),
      }), true;
    }
    if (method === "GET" && path === "/hooks/api/computers/frames") {
      return replay(req, res, url, "/api/computers/frames", method);
    }

    // MCP servers: the desktop list and the per-bot list, plus enable/disable.
    // The desktop routes need the admin scope on the app port; the replay
    // runs them as the loopback owner, so an owner key reaches them here.
    if (method === "GET" && path === "/hooks/api/mcp/servers") return replay(req, res, url, "/api/mcp/servers", method);
    if (parts[2] === "bots" && parts[4] === "mcp-servers" && method === "GET" && parts.length === 5) {
      const botId = botOr404(3);
      if (!botId) return true;
      return replay(req, res, url, `/api/bots/${botId}/mcp-servers`, method);
    }
    if (parts[2] === "mcp" && parts[3] === "servers" && method === "PATCH" && parts.length === 5 && /^[\w-]{1,128}$/.test(parts[4]!)) {
      return replay(req, res, url, `/api/mcp/servers/${parts[4]}`, method);
    }

    // Admin activity: the desktop's audit log, with its query filters.
    if (method === "GET" && path === "/hooks/api/activity") return replay(req, res, url, "/api/admin-activity", method);

    return false;
  };
}
