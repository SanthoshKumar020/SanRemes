import { decideDraft, readJson, requireAdmin, sendJson } from "../lib/core.mjs";
import { store } from "../lib/store.mjs";

export default async function handler(req, res) {
  if (req.method === "GET") return sendJson(res, 200, { drafts: await store.list("drafts") });
  if (req.method === "POST") {
    if (!requireAdmin(req)) return sendJson(res, 401, { error: "admin token required" });
    const { id, action } = await readJson(req);
    const result = await decideDraft(id, action);
    if (!result) return sendJson(res, 404, { error: "draft not found" });
    return sendJson(res, result.blocked ? 422 : 200, result);
  }
  return sendJson(res, 405, { error: "method not allowed" });
}
