// GET /api/delegation-gate?botId= reads one bot's delegation gate; POST /api/delegation-gate
// { botId, gate: "off" | "ask" } turns it on or off. The gate itself lives in
// server/delegation-gate.ts; this route only reads and writes the person's choice.
import { delegationGateFor, setDelegationGate, type DelegationGateMode } from "../delegation-gate.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createDelegationGateRoutes(): RouteHandler {
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path !== "/api/delegation-gate") return PASS;
    if (method === "GET") {
      const botId = url.searchParams.get("botId") ?? "";
      if (!botId) return json(res, 400, { error: "botId is required" });
      return json(res, 200, { botId, gate: delegationGateFor(botId) });
    }
    if (method !== "POST") return json(res, 405, { error: "Use GET or POST." });
    const body: unknown = await readBody(req, 4096);
    const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
    const botId = typeof record?.botId === "string" ? record.botId : "";
    const gate = typeof record?.gate === "string" ? record.gate : "";
    if (!botId || (gate !== "off" && gate !== "ask")) return json(res, 400, { error: "Send botId and gate \"off\" or \"ask\"." });
    if (!setDelegationGate(botId, gate as DelegationGateMode)) return json(res, 400, { error: "That bot id cannot hold a gate." });
    return json(res, 200, { botId, gate: delegationGateFor(botId) });
  };
}
