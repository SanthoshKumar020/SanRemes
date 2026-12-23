import { bufferExport, requireAdmin, sendJson } from "../lib/core.mjs";
import { store } from "../lib/store.mjs";

export default async function handler(req, res) {
  if (req.url?.includes("health")) {
    return sendJson(res, 200, { ok: true, durableStore: store.durable(), mode: "cron-driven, not always-on" });
  }
  if (!requireAdmin(req)) return sendJson(res, 401, { error: "admin token required" });
  return sendJson(res, 200, { buffer: await bufferExport() });
}
