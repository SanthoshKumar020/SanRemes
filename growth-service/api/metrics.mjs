import { ingestMetric, metricsSummary, readJson, requireAdmin, sendJson } from "../lib/core.mjs";

export default async function handler(req, res) {
  if (req.method === "GET") return sendJson(res, 200, await metricsSummary());
  if (req.method === "POST") {
    if (!requireAdmin(req)) return sendJson(res, 401, { error: "admin token required" });
    return sendJson(res, 201, { event: await ingestMetric(await readJson(req)) });
  }
  return sendJson(res, 405, { error: "method not allowed" });
}
