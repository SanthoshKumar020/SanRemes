// Governance scope and audit endpoints, on the server instead of one browser's storage.
//   GET    /api/governance/audit-verify   hash-chain verification of the decision log
//   GET    /api/governance/scope?botId=   the bot's effective scope manifest (stored, or the defaults)
//   PUT    /api/governance/scope         save a scope manifest: { botId, manifest }
import { DATA_DIR } from "../config.ts";
import { verifyDecisionLog } from "../decision-log.ts";
import { getManifest, saveManifest } from "../governance/store.ts";
import { normalizeManifest } from "../governance/manifest.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export function createGovernanceRoutes(): RouteHandler {
  return async (ctx: RouteContext) => {
    const { req, res, url, path, method, json, readBody } = ctx;
    if (path === "/api/governance/audit-verify" && method === "GET") {
      return json(res, 200, verifyDecisionLog(DATA_DIR));
    }
    if (path === "/api/governance/scope" && method === "GET") {
      const botId = url.searchParams.get("botId") ?? "";
      if (!botId) return json(res, 400, { error: "botId is required" });
      return json(res, 200, { manifest: getManifest(botId) });
    }
    if (path === "/api/governance/scope" && method === "PUT") {
      const body: unknown = await readBody(req, 64_000);
      const record = body && typeof body === "object" && !Array.isArray(body)
        ? body as Record<string, unknown>
        : null;
      const botId = typeof record?.botId === "string" ? record.botId : "";
      if (!botId) return json(res, 400, { error: "botId is required" });
      const manifest = normalizeManifest(record?.manifest, botId);
      if (!manifest) return json(res, 400, { error: "manifest must be a version 1 scope manifest for this bot" });
      const saved = saveManifest(manifest);
      if (!saved) return json(res, 500, { error: "The scope manifest could not be saved." });
      return json(res, 200, { manifest: saved });
    }
    return PASS;
  };
}
