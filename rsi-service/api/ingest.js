import { rateLimited, readJsonBody, state, validateEvent } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
  if (rateLimited(req)) return res.status(429).json({ error: "rate limited" });
  const body = await readJsonBody(req);
  if (!body || typeof body !== "object") return res.status(400).json({ error: "send a JSON object" });
  const raw = Array.isArray(body.events) ? body.events : [body.event ?? body];
  if (raw.length > 100) return res.status(400).json({ error: "batch too large" });
  for (const event of raw) {
    const error = validateEvent(event);
    if (error) return res.status(400).json({ error });
  }
  // Metrics only, ring-capped. Swap for KV/Neon when RSI_KV_URL is set (README).
  state.events.push(...raw);
  if (state.events.length > 10_000) state.events.splice(0, state.events.length - 10_000);
  return res.status(200).json({ accepted: raw.length, stored: state.events.length });
}
