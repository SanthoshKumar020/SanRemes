// POST /api/herald/dispatch sends a task to another bot (async, or sync with
// a wait for the reply); POST /api/herald/reply delivers a target bot's reply
// to a waiting dispatch; POST /api/herald/message sends one bot a direct
// message from another; GET /api/herald/receipts lists the delivery receipts.
// Delivery itself is the injected function in server/hermes-herald.ts —
// without room/handoff wiring behind it a dispatch records as failed, never
// as silently delivered.
import { createHerald, type Herald } from "../hermes-herald.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface HeraldRouteDeps {
  herald?: Herald;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createHeraldRoutes(deps: HeraldRouteDeps = {}): RouteHandler {
  const herald = deps.herald ?? createHerald({
    deliver: async () => {
      throw new Error("no room delivery is wired for cross-profile dispatch yet");
    },
  });
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/herald/receipts" && method === "GET") {
      return json(res, 200, { receipts: herald.receipts(), messages: herald.messages() });
    }
    if (path === "/api/herald/dispatch" && method === "POST") {
      const body: unknown = await readBody(req, 16_384);
      const record = isRecord(body) ? body : null;
      const from = typeof record?.from === "string" ? record.from : "";
      const to = typeof record?.to === "string" ? record.to : "";
      const text = typeof record?.text === "string" ? record.text : "";
      const mode = record?.mode === "sync" ? "sync" : "async";
      const timeoutMs = typeof record?.timeoutMs === "number" ? record.timeoutMs : undefined;
      try {
        const result = await herald.dispatch({ from, to, text, mode, ...(timeoutMs !== undefined ? { timeoutMs } : {}) });
        return json(res, 200, result);
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : "the dispatch was refused" });
      }
    }
    if (path === "/api/herald/reply" && method === "POST") {
      const body: unknown = await readBody(req, 16_384);
      const record = isRecord(body) ? body : null;
      const id = typeof record?.id === "string" ? record.id : "";
      const reply = typeof record?.reply === "string" ? record.reply : "";
      if (!id || !reply) return json(res, 400, { error: "Send id and reply." });
      if (!herald.resolveReply(id, reply)) return json(res, 404, { error: "No dispatch is waiting for that reply." });
      return json(res, 200, { delivered: true });
    }
    if (path === "/api/herald/message" && method === "POST") {
      const body: unknown = await readBody(req, 16_384);
      const record = isRecord(body) ? body : null;
      const fromBotId = typeof record?.fromBotId === "string" ? record.fromBotId : "";
      const toBotId = typeof record?.toBotId === "string" ? record.toBotId : "";
      const text = typeof record?.text === "string" ? record.text : "";
      try {
        const message = await herald.sendAgentMessage(fromBotId, toBotId, text);
        return json(res, 200, { message });
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : "the message was refused" });
      }
    }
    return PASS;
  };
}
