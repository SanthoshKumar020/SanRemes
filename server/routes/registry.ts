// The registry, read-only: every System and Skill with its version, its
// source, and what it depends on, plus the catalog's health. Nothing here
// creates, edits or deletes anything: Systems and Skills are managed where
// they live, this only lists them and reports what does not line up.
import { loadBundledSkills, loadUserSkills, skillsLibraryRoot } from "../skill-library.ts";
import type { SystemsStore } from "../systems/store.ts";
import { buildCatalog, catalogHealth, findEntry } from "../registry/catalog.ts";
import { PASS, type RouteHandler } from "./table.ts";

export const REGISTRY_PATH = "/api/registry";

export interface RegistryRouteDeps {
  systems: SystemsStore;
  dataDir?: string;
}

export function createRegistryRoutes(deps: RegistryRouteDeps): RouteHandler {
  const { systems, dataDir } = deps;
  const catalog = () => buildCatalog({
    systems: systems.list(),
    bundledSkills: loadBundledSkills(),
    userSkills: loadUserSkills(skillsLibraryRoot(dataDir)),
  });
  return async ({ res, path, method, json }) => {
    if (path === REGISTRY_PATH && method === "GET") {
      const entries = catalog();
      return json(res, 200, { entries, problems: catalogHealth(entries) });
    }
    if (path === `${REGISTRY_PATH}/health` && method === "GET") {
      const entries = catalog();
      return json(res, 200, { problems: catalogHealth(entries), total: entries.length });
    }
    const parts = path.split("/");
    if (parts.length === 5 && parts[1] === "api" && parts[2] === "registry" && method === "GET") {
      const kind = parts[3];
      if (kind !== "system" && kind !== "skill") return PASS;
      let id: string;
      try {
        id = decodeURIComponent(parts[4]!);
      } catch {
        return json(res, 400, { error: "Invalid registry id." });
      }
      const entry = findEntry(catalog(), kind, id);
      if (!entry) return json(res, 404, { error: "No such registry entry." });
      return json(res, 200, { entry });
    }
    return PASS;
  };
}
