import { requireCron, runDailyJob, sendJson } from "../../lib/core.mjs";

// Vercel Cron wakes this daily; the function is not always-on.
export default async function handler(req, res) {
  if (!requireCron(req)) return sendJson(res, 401, { error: "unauthorized" });
  const dateKey = new Date().toISOString().slice(0, 10);
  sendJson(res, 200, await runDailyJob(dateKey));
}
