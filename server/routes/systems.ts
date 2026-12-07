// Systems: the named, reusable instruction bundles. List, create, edit,
// duplicate and delete, plus a bot's default System and the System attached
// to one chat thread.
import type { SystemsStore } from "../systems/store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export const SYSTEMS_PATH = "/api/systems";

export interface SystemsRouteDeps {
  store: SystemsStore;
}

function systemIdFrom(path: string): string | undefined {
  const parts = path.split("/");
  if (parts.length !== 4 || parts[1] !== "api" || parts[2] !== "systems") return undefined;
  try {
    const id = decodeURIComponent(parts[3]!);
    return id ? id : undefined;
  } catch {
    return undefined;
  }
}

function duplicateIdFrom(path: string): string | undefined {
  const parts = path.split("/");
  if (parts.length !== 5 || parts[1] !== "api" || parts[2] !== "systems" || parts[4] !== "duplicate") return undefined;
  try {
    const id = decodeURIComponent(parts[3]!);
    return id ? id : undefined;
  } catch {
    return undefined;
  }
}

export function createSystemsRoutes(deps: SystemsRouteDeps): RouteHandler {
  const { store } = deps;
  return async ({ req, res, path, method, url, json, readBody }) => {
    if (path === SYSTEMS_PATH && method === "GET") {
      const data = {
        systems: store.list(),
        botDefaults: store.readDefaults(),
        threadAttachments: store.readAttachments(),
      };
      return json(res, 200, data);
    }
    if (path === SYSTEMS_PATH && method === "POST") {
      const record = store.create(await readBody(req, 128_000));
      if (!record) return json(res, 400, { error: "A System needs at least a name." });
      return json(res, 201, record);
    }
    if (path === `${SYSTEMS_PATH}/resolve` && method === "GET") {
      const botId = url.searchParams.get("botId") ?? "";
      const threadId = url.searchParams.get("threadId") ?? "";
      if (!botId || !threadId) return json(res, 400, { error: "botId and threadId are required." });
      const system = store.resolve(botId, threadId);
      return json(res, 200, system === undefined ? {} : { system });
    }
    if (path === `${SYSTEMS_PATH}/defaults` && method === "POST") {
      const body = await readBody(req, 64_000) as { botId?: unknown; systemId?: unknown };
      if (typeof body?.botId !== "string" || !body.botId) return json(res, 400, { error: "botId is required." });
      const systemId = body.systemId === null ? null : typeof body.systemId === "string" ? body.systemId : undefined;
      if (systemId === undefined) return json(res, 400, { error: "systemId must be a System id or null." });
      if (!store.setBotDefault(body.botId, systemId)) return json(res, 404, { error: "System not found." });
      return json(res, 200, { ok: true });
    }
    if (path === `${SYSTEMS_PATH}/attach` && method === "POST") {
      const body = await readBody(req, 64_000) as { threadId?: unknown; systemId?: unknown };
      if (typeof body?.threadId !== "string" || !body.threadId) return json(res, 400, { error: "threadId is required." });
      const systemId = body.systemId === null ? null : typeof body.systemId === "string" ? body.systemId : undefined;
      if (systemId === undefined) return json(res, 400, { error: "systemId must be a System id or null." });
      if (!store.attachThread(body.threadId, systemId)) return json(res, 404, { error: "System not found." });
      return json(res, 200, { ok: true });
    }
    const duplicateId = duplicateIdFrom(path);
    if (duplicateId !== undefined) {
      if (method !== "POST") return PASS;
      const record = store.duplicate(duplicateId);
      if (!record) return json(res, 404, { error: "System not found." });
      return json(res, 201, record);
    }
    const id = systemIdFrom(path);
    if (id === undefined) return PASS;
    if (method === "PATCH") {
      const record = store.updateSystem(id, await readBody(req, 128_000));
      if (!record) return json(res, 404, { error: "System not found." });
      return json(res, 200, record);
    }
    if (method === "DELETE") {
      if (!store.remove(id)) return json(res, 404, { error: "System not found." });
      return json(res, 200, { ok: true });
    }
    return PASS;
  };
}
