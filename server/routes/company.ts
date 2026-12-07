import type { IncomingMessage } from "node:http";
import { homedir } from "node:os";
import type { RequestAuth } from "../request-auth.ts";
import type { NeedsYouItem } from "../../shared/today.ts";
import { toolRequestText } from "../../src/lib/company.ts";
import type { CompanyStore } from "../company-store.ts";
import { DepartmentStore } from "../departments.ts";
import { isFieldPackId } from "../field-packs/index.ts";
import { createDepartmentRoutes } from "./departments.ts";
import { createCompanyUiRoutes } from "./company-ui.ts";
import { createIntegrationsRoutes } from "./integrations.ts";
import { ensureWorkspaceLayout, normalizeWorkspaceRoot } from "../workspace/paths.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CompanyAuditEvent {
  action: "grant" | "use" | "revoke";
  app?: string;
  botId?: string;
  detail: string;
  companyId: string;
  companyName: string;
}

export interface CompanyRouteDeps {
  store: CompanyStore;
  /** The rooms' group ids and thread ids, so a tool request opens its room. */
  groups: () => ReadonlyArray<{ id: string; threadId: string }>;
  /** The server's audit log, when it records: grant, use and revoke. */
  audit?: (event: CompanyAuditEvent, auth: RequestAuth, req: IncomingMessage) => void;
}

const COMPANY_ID = /^\/api\/companies\/([\w-]{1,128})$/;
const COMPANY_ACCEPT = /^\/api\/companies\/([\w-]{1,128})\/accept$/;
const COMPANY_ACTIVATE = /^\/api\/companies\/([\w-]{1,128})\/activate$/;
const TOOL_REQUESTS = /^\/api\/companies\/([\w-]{1,128})\/tool-requests$/;
const TOOL_REQUEST_RESOLVE = /^\/api\/companies\/([\w-]{1,128})\/tool-requests\/([\w-]{1,128})\/resolve$/;
const CONNECTION_REVOKE = /^\/api\/companies\/([\w-]{1,128})\/connections\/([\w-]+)\/revoke$/;
const CONNECTION_USE = /^\/api\/companies\/([\w-]{1,128})\/connection-use$/;
const COMPANY_AUDIT = /^\/api\/companies\/([\w-]{1,128})\/audit$/;

/** The open tool requests as Needs you items: the bot, the tool it needs,
 * and what it was trying to do. A request with no room to open is skipped. */
export function companyToolRequestItems(
  store: CompanyStore,
  groups: () => ReadonlyArray<{ id: string; threadId: string }>,
): NeedsYouItem[] {
  const threadOf = new Map(groups().map((group) => [group.id, group.threadId]));
  const items: NeedsYouItem[] = [];
  for (const { company, request } of store.openToolRequests()) {
    const threadId = request.threadId ?? (company.groupId ? threadOf.get(company.groupId) : undefined);
    if (!threadId) continue;
    const botId = company.bots.find((entry) => entry.botId === request.botId)?.botId ?? request.botId;
    items.push({
      kind: "tool-request",
      id: request.id,
      at: request.at,
      companyId: company.id,
      companyName: company.name,
      app: request.app,
      appLabel: request.appLabel,
      botId,
      botIds: [botId],
      threadId,
      text: toolRequestText(request.appLabel, request.purpose),
      purpose: request.purpose,
    });
  }
  return items.sort((a, b) => b.at - a.at);
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function createCompanyRoutes(deps: CompanyRouteDeps): RouteHandler {
  const { store } = deps;
  const departments = new DepartmentStore({ dataDir: store.dataDir() });
  const departmentRoutes = createDepartmentRoutes({ store: departments, companies: store });
  const companyUiRoutes = createCompanyUiRoutes({ companies: store, dataDir: store.dataDir() });
  const integrationsRoutes = createIntegrationsRoutes({ companies: store, dataDir: store.dataDir() });
  return async ({ req, res, path, method, auth, json, readBody }) => {
    const departmentResult = await departmentRoutes({ req, res, url: new URL(`http://localhost${path}`), path, method, auth, json, readBody });
    if (departmentResult !== PASS) return departmentResult;
    const companyUiResult = await companyUiRoutes({ req, res, url: new URL(`http://localhost${path}`), path, method, auth, json, readBody });
    if (companyUiResult !== PASS) return companyUiResult;
    const integrationsResult = await integrationsRoutes({ req, res, url: new URL(`http://localhost${path}`), path, method, auth, json, readBody });
    if (integrationsResult !== PASS) return integrationsResult;
    if (method === "GET" && path === "/api/companies") {
      return json(res, 200, { companies: store.list() });
    }
    if (method === "POST" && path === "/api/companies") {
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "company must be a JSON object" });
      if (body.fieldPackId !== undefined && !isFieldPackId(body.fieldPackId)) {
        return json(res, 400, { error: "fieldPackId must be a field pack" });
      }
      const created = store.create(body as never);
      if ("error" in created) return json(res, 400, { error: created.error });
      if (body.fieldPackId !== undefined) {
        const seeded = departments.createForCompany(created.id, body.fieldPackId as never);
        if ("error" in seeded) return json(res, 400, { error: seeded.error });
        return json(res, 201, { company: created, departments: seeded });
      }
      return json(res, 201, { company: created });
    }
    let m: RegExpMatchArray | null = null;
    m = path.match(COMPANY_AUDIT);
    if (m && method === "GET") {
      const company = store.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      return json(res, 200, { audit: company.audit });
    }
    m = path.match(TOOL_REQUESTS);
    if (m && method === "POST") {
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "tool request must be a JSON object" });
      const request = store.raiseToolRequest(m[1]!, body as never);
      if ("error" in request) return json(res, 400, { error: request.error });
      return json(res, 201, { request });
    }
    m = path.match(TOOL_REQUEST_RESOLVE);
    if (m && method === "POST") {
      const body = await readBody(req);
      if (!isObject(body) || (body.decision !== "connect" && body.decision !== "fallback" && body.decision !== "skip")) {
        return json(res, 400, { error: "decision must be connect, fallback or skip" });
      }
      const before = store.get(m[1]!);
      const resolved = store.resolveToolRequest(m[1]!, m[2]!, body.decision, typeof body.connectionId === "string" ? body.connectionId : undefined);
      if ("error" in resolved) return json(res, 400, { error: resolved.error });
      if (body.decision === "connect" && before) {
        const requestId = m[2]!;
        const request = before.toolRequests.find((entry) => entry.id === requestId);
        if (request) deps.audit?.({ action: "use", app: request.app, botId: request.botId, detail: toolRequestText(request.appLabel, request.purpose), companyId: before.id, companyName: before.name }, auth, req);
      }
      return json(res, 200, { company: resolved });
    }
    m = path.match(CONNECTION_REVOKE);
    if (m && method === "POST") {
      const revoked = store.revokeConnection(m[1]!, m[2]!);
      if ("error" in revoked) return json(res, 400, { error: revoked.error });
      deps.audit?.({ action: "revoke", app: m[2], detail: `Revoked ${m[2]}.`, companyId: revoked.id, companyName: revoked.name }, auth, req);
      return json(res, 200, { company: revoked });
    }
    m = path.match(CONNECTION_USE);
    if (m && method === "POST") {
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "connection use must be a JSON object" });
      const entry = store.recordConnectionUse(m[1]!, body as never);
      if ("error" in entry) return json(res, 400, { error: entry.error });
      const company = store.get(m[1]!);
      if (company) deps.audit?.({ action: "use", app: entry.app, botId: entry.botId, detail: entry.detail, companyId: company.id, companyName: company.name }, auth, req);
      return json(res, 200, { entry });
    }
    m = path.match(COMPANY_ID);
    if (m && method === "PATCH") {
      const body = await readBody(req);
      if (!isObject(body) || typeof body.workspaceRoot !== "string") {
        return json(res, 400, { error: "workspaceRoot must be a path string" });
      }
      let root: string;
      try {
        root = normalizeWorkspaceRoot(body.workspaceRoot, homedir());
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : "that folder cannot be used" });
      }
      ensureWorkspaceLayout(root);
      const updated = store.update(m[1]!, { workspaceRoot: root });
      if ("error" in updated) return json(res, 400, { error: updated.error });
      return json(res, 200, { company: updated });
    }
    m = path.match(COMPANY_ID);
    if (m && method === "GET") {
      const company = store.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      return json(res, 200, { company });
    }
    m = path.match(COMPANY_ACCEPT);
    if (m && method === "POST") {
      const accepted = store.accept(m[1]!);
      if ("error" in accepted) return json(res, 400, { error: accepted.error });
      return json(res, 200, { company: accepted });
    }
    m = path.match(COMPANY_ACTIVATE);
    if (m && method === "POST") {
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "activation must be a JSON object" });
      const before = store.get(m[1]!);
      const activated = store.activate(m[1]!, body as never);
      if ("error" in activated) return json(res, 400, { error: activated.error });
      if (before) {
        for (const grant of activated.connections) {
          deps.audit?.({ action: "grant", app: grant.app, detail: `Connected ${grant.appLabel} for ${grant.allowedRoles.join(", ") || "the team"}.`, companyId: activated.id, companyName: activated.name }, auth, req);
        }
      }
      return json(res, 200, { company: activated });
    }
    return PASS;
  };
}
