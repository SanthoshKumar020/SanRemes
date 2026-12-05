import { z } from "zod";

import type { SecurityScanHost } from "../security-scan/host.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface SecurityScanRouteDeps {
  host: SecurityScanHost;
}

const runBodySchema = z.object({
  server: z.string().min(1).max(100).optional(),
  skill: z.string().min(1).max(200).optional(),
  botId: z.string().min(1).max(100).optional(),
}).strict();
const modeBodySchema = z.object({
  mode: z.enum(["block", "warn", "off"]),
}).strict();
const dismissBodySchema = z.object({
  source: z.string().min(1).max(300),
  finding: z.string().min(1).max(512).optional(),
}).strict();

/** GET /api/security-scan: the latest report. POST /api/security-scan/run: scan one server or skill now, or every
 * server and skill in the background (202) when the body names nothing. POST /api/security-scan/mode: what enabling
 * a flagged skill does (block, warn, or off). POST /api/security-scan/dismiss: dismiss one finding, or a whole
 * source's findings when no finding is named. A scan lists tools and reads files only; it never calls a tool or
 * runs a skill. */
export function createSecurityScanRoutes(deps: SecurityScanRouteDeps): RouteHandler {
  const { host } = deps;
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/security-scan") {
      if (method !== "GET") return json(res, 405, { error: "method not allowed" });
      return json(res, 200, host.report());
    }
    if (path === "/api/security-scan/run") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const parsed = runBodySchema.safeParse(await readBody(req, 20_480).catch(() => null));
      if (!parsed.success) return json(res, 400, { error: "A scan needs a server name, or a skill name with its bot." });
      const { server, skill, botId } = parsed.data;
      if (server && skill) return json(res, 400, { error: "Scan one server or one skill at a time." });
      if (server) {
        const result = await host.scanServer(server);
        return json(res, 200, { ...result, report: host.report() });
      }
      if (skill) {
        if (!botId) return json(res, 400, { error: "Scanning a skill needs its bot." });
        const result = await host.scanSkill(botId, skill);
        return json(res, 200, { ...result, report: host.report() });
      }
      void host.scanAll().catch(() => {});
      return json(res, 202, { started: true, report: host.report() });
    }
    if (path === "/api/security-scan/mode") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const parsed = modeBodySchema.safeParse(await readBody(req, 20_480).catch(() => null));
      if (!parsed.success) return json(res, 400, { error: "mode must be block, warn, or off" });
      host.setMode(parsed.data.mode);
      return json(res, 200, host.report());
    }
    if (path === "/api/security-scan/dismiss") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const parsed = dismissBodySchema.safeParse(await readBody(req, 20_480).catch(() => null));
      if (!parsed.success) return json(res, 400, { error: "Dismissing needs the source to dismiss." });
      if (!host.dismiss(parsed.data.source, parsed.data.finding)) return json(res, 404, { error: "That scan finding is already gone." });
      return json(res, 200, host.report());
    }
    return PASS;
  };
}
