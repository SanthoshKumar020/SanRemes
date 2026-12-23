import { addLead, readJson, requireAdmin, sendJson } from "../lib/core.mjs";
import { store } from "../lib/store.mjs";

// Fundraising CRM: research/score/draft only. This API cannot send anything.
export default async function handler(req, res) {
  if (req.method === "GET") return sendJson(res, 200, { leads: await store.list("leads") });
  if (req.method === "POST") {
    if (!requireAdmin(req)) return sendJson(res, 401, { error: "admin token required" });
    return sendJson(res, 201, { lead: await addLead(await readJson(req)) });
  }
  return sendJson(res, 405, { error: "method not allowed" });
}
