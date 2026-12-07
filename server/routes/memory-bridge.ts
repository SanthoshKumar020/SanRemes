// Memory Bridge routes: the operator approves a folder explicitly, then
// searches and reads it. Nothing is readable before approval; the bridge
// itself never writes. POST /api/memory-bridge/approve { path },
// GET /api/memory-bridge/folders, POST /api/memory-bridge/revoke { id },
// GET /api/memory-bridge/search?folderId=&q=,
// GET /api/memory-bridge/read?folderId=&file=.
import { createMemoryBridge, type MemoryBridge } from "../memory-bridge.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface MemoryBridgeRouteDeps {
  bridge?: MemoryBridge;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createMemoryBridgeRoutes(deps: MemoryBridgeRouteDeps = {}): RouteHandler {
  const bridge = deps.bridge ?? createMemoryBridge();
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path === "/api/memory-bridge/folders" && method === "GET") {
      return json(res, 200, { folders: bridge.listFolders() });
    }
    if (path === "/api/memory-bridge/approve" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const folderPath = typeof record?.path === "string" ? record.path : "";
      const folder = bridge.approveFolder(folderPath);
      if (!folder) return json(res, 400, { error: "That path is not a readable folder." });
      return json(res, 200, { folder });
    }
    if (path === "/api/memory-bridge/revoke" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const id = typeof record?.id === "string" ? record.id : "";
      if (!bridge.revokeFolder(id)) return json(res, 404, { error: "No approved folder has that id." });
      return json(res, 200, { revoked: true });
    }
    if (path === "/api/memory-bridge/search" && method === "GET") {
      const folderId = url.searchParams.get("folderId") ?? "";
      const query = url.searchParams.get("q") ?? "";
      if (!bridge.isApproved(folderId)) return json(res, 404, { error: "No approved folder has that id." });
      return json(res, 200, { matches: bridge.search(folderId, query) });
    }
    if (path === "/api/memory-bridge/read" && method === "GET") {
      const folderId = url.searchParams.get("folderId") ?? "";
      const file = url.searchParams.get("file") ?? "";
      if (!bridge.isApproved(folderId)) return json(res, 404, { error: "No approved folder has that id." });
      const content = bridge.read(folderId, file);
      if (content === null) return json(res, 400, { error: "That file cannot be read from the approved folder." });
      return json(res, 200, { file, content });
    }
    return PASS;
  };
}
