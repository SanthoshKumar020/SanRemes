// GET /api/model-sync lists the presets, the active preset, the
// bot-to-role assignments, the bots and the recorded applications.
// POST /api/model-sync/presets { name, roles } stores a custom preset
// (provider and model validated against the known catalogs).
// POST /api/model-sync/active { presetId } makes a preset active without
// applying it. POST /api/model-sync/assign { botId, role } pins a bot to
// a role. POST /api/model-sync/apply { presetId } applies that preset
// across the fleet and makes it active. POST
// /api/model-sync/:id/apply applies one pending application once an
// applier is wired. The default wiring has no bot store:
// server/routes/table.ts cannot reach it, and server/index.ts may only
// shrink. A valid apply therefore records as pending and the reply says
// to change the models in the app's model picker; listing, creating and
// assigning answer fully.
import { createModelSync, type ModelSyncOptions, type ModelSyncRole, type RoleModel, MODEL_SYNC_ROLES } from "../model-sync.ts";
import { FREE_MODEL_PREFERENCE } from "../drivers/openrouter-free.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface ModelSyncRouteDeps {
  sync?: ReturnType<typeof createModelSync>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseRoles(value: unknown): Record<ModelSyncRole, RoleModel> | null {
  if (!isRecord(value)) return null;
  const roles = {} as Record<ModelSyncRole, RoleModel>;
  for (const role of MODEL_SYNC_ROLES) {
    const entry = value[role];
    if (!isRecord(entry) || typeof entry.provider !== "string" || typeof entry.model !== "string") return null;
    roles[role] = { provider: entry.provider, model: entry.model };
  }
  return roles;
}

function defaultSync(): ReturnType<typeof createModelSync> {
  const options: ModelSyncOptions = {
    listBots: () => [],
    catalog: [...FREE_MODEL_PREFERENCE],
    setModel: () => false,
  };
  return createModelSync(options);
}

const APPLY_ONE = /^\/api\/model-sync\/([\w-]{1,128})\/apply$/;

export function createModelSyncRoutes(deps: ModelSyncRouteDeps = {}): RouteHandler {
  const sync = deps.sync ?? defaultSync();
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/model-sync" && method === "GET") {
      return json(res, 200, sync.status());
    }
    if (path === "/api/model-sync/presets" && method === "POST") {
      const body: unknown = await readBody(req, 8192);
      const record = isRecord(body) ? body : null;
      const name = typeof record?.name === "string" ? record.name : "";
      const roles = parseRoles(record?.roles);
      if (!name.trim()) return json(res, 400, { error: "Send a preset name." });
      if (!roles) return json(res, 400, { error: "Send roles for main, auxiliary and sub-agent, each with a provider and a model." });
      const created = sync.createPreset(name, roles);
      if ("error" in created) return json(res, 400, { error: created.error });
      return json(res, 200, { preset: created.preset });
    }
    if (path === "/api/model-sync/active" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const presetId = typeof record?.presetId === "string" ? record.presetId : "";
      if (!presetId.trim()) return json(res, 400, { error: "Send a preset id." });
      const preset = sync.setActive(presetId);
      if (!preset) return json(res, 404, { error: "No preset has that id." });
      return json(res, 200, { preset });
    }
    if (path === "/api/model-sync/assign" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const botId = typeof record?.botId === "string" ? record.botId : "";
      const role = typeof record?.role === "string" ? record.role : "";
      if (!botId.trim() || !role.trim()) return json(res, 400, { error: "Send a bot id and a role." });
      const assigned = sync.assign(botId, role as ModelSyncRole);
      if ("error" in assigned) return json(res, 400, { error: assigned.error });
      return json(res, 200, { botId, role: assigned.role });
    }
    if (path === "/api/model-sync/apply" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const presetId = typeof record?.presetId === "string" ? record.presetId : "";
      if (!presetId.trim()) return json(res, 400, { error: "Send a preset id." });
      const result = sync.applyPreset(presetId, "desktop");
      if ("error" in result) return json(res, 404, { error: result.error });
      return json(res, 200, { preset: result.preset, applications: result.applications });
    }
    const match = APPLY_ONE.exec(path);
    if (match && method === "POST") {
      const applied = sync.applyApplication(match[1]!);
      if (!applied) return json(res, 404, { error: "No pending model-sync application has that id." });
      return json(res, 200, { application: applied });
    }
    return PASS;
  };
}
