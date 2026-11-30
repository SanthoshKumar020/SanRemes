// GET /api/connectors/tools, GET /api/connectors, and the authorize/remove
// calls behind the Apps page. The catalog and connected-apps listing live in
// connectors-listing.ts.
import type * as Composio from "../composio.ts";
import type { AppConfig } from "../config.ts";
import { PASS, type RouteHandler } from "./table.ts";

type ConnectorStatus = Awaited<ReturnType<typeof Composio.connectionStatus>>;

export interface ConnectorRoutesDeps {
  cfg(): AppConfig;
  composio: Pick<typeof Composio, "connectorAvailability" | "listConnectorTools" | "connectionStatus" | "CURATED_SLUGS" | "authorizeService" | "removeAccount" | "removeService">;
  toolListing(): Record<string, unknown> | null;
  appRefusal(slug: string): string | undefined;
  noteConnection(change: "added" | "removed"): void;
  connectionAdded(slug: string, email: string | null): void;
  connectionRemoved(slug: string): void;
  settleServices(services: ConnectorStatus): void;
}

export function createConnectorRoutes(deps: ConnectorRoutesDeps): RouteHandler {
  return async ({ req, res, url, path, method, auth, json, readBody }) => {
    const cfg = deps.cfg();
    if (method === "GET" && path === "/api/connectors/tools") {
      const availability = deps.composio.connectorAvailability(cfg);
      const nativeTools = { ...deps.toolListing() };
      if (availability !== "configured") {
        return json(res, 200, { configured: Object.keys(nativeTools).length > 0, services: nativeTools });
      }
      try {
        return json(res, 200, { configured: true, services: { ...await deps.composio.listConnectorTools(cfg), ...nativeTools } });
      } catch (e) {
        return json(res, 502, { configured: true, services: {}, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (method === "GET" && path === "/api/connectors") {
      const services = (url.searchParams.get("services") ?? "").split(",").filter(Boolean);
      const availability = deps.composio.connectorAvailability(cfg);
      if (availability !== "configured") {
        return json(res, 200, {
          configured: false,
          credentialStore: availability === "unreadable" ? "unavailable" : "ok",
          services: {},
        });
      }
      const status = await deps.composio.connectionStatus(cfg, services.length ? services : deps.composio.CURATED_SLUGS); if (services.length) deps.settleServices(status); // Settings polls these after Connect: older open cards stop waiting.
      return json(res, 200, { configured: true, services: status });
    }
    const m = path.match(/^\/api\/connectors\/([\w-]+)\/authorize$/);
    if (m && method === "POST") {
      const body = await readBody(req); const refused = deps.appRefusal(m[1]); if (refused) return json(res, 403, { error: refused, code: "managed_policy" });
      const started = await deps.composio.authorizeService(cfg, m[1], body.alias); deps.noteConnection("added"); deps.connectionAdded(m[1], auth.kind === "session" ? auth.session.email ?? null : null); return json(res, 200, started);
    }
    const accountsMatch = path.match(/^\/api\/connectors\/([\w-]+)\/accounts\/([A-Za-z0-9][A-Za-z0-9_-]{0,127})$/);
    if (accountsMatch && method === "DELETE") { const removed = await deps.composio.removeAccount(cfg, accountsMatch[1], accountsMatch[2]); deps.noteConnection("removed"); return json(res, 200, removed); }
    const serviceMatch = path.match(/^\/api\/connectors\/([\w-]+)$/);
    if (serviceMatch && method === "DELETE") { const removed = await deps.composio.removeService(cfg, serviceMatch[1]); deps.noteConnection("removed"); deps.connectionRemoved(serviceMatch[1]); return json(res, 200, removed); }
    return PASS;
  };
}
