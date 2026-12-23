import { requireCron, sendJson, weeklyExperiment } from "../../lib/core.mjs";

export default async function handler(req, res) {
  if (!requireCron(req)) return sendJson(res, 401, { error: "unauthorized" });
  sendJson(res, 200, { proposal: await weeklyExperiment() });
}
