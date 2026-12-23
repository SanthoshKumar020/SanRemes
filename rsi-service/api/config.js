import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { validateBundle } from "./_lib.js";

function loadBundle() {
  if (process.env.RSI_CONFIG_BUNDLE_JSON) {
    try { return JSON.parse(process.env.RSI_CONFIG_BUNDLE_JSON); } catch { return null; }
  }
  try {
    return JSON.parse(readFileSync(join(process.cwd(), "config.json"), "utf8"));
  } catch {
    return {
      bundleVersion: 1,
      minAppVersion: "1.2.0",
      cohort: "stable",
      expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      canaryPercent: 100,
      ui: {},
      flags: {},
    };
  }
}

export default function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "method not allowed" });
  const bundle = loadBundle();
  const error = bundle && validateBundle(bundle);
  if (!bundle || error) return res.status(500).json({ error: `configured bundle invalid: ${error ?? "unparseable"}` });
  // Canary selection is deterministic on the client (installId + cohort);
  // the bundle carries canaryPercent and every client gets the same bytes.
  const body = JSON.stringify(bundle);
  const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"`;
  res.setHeader("etag", etag);
  res.setHeader("cache-control", "public, max-age=300");
  if (req.headers["if-none-match"] === etag) return res.status(304).end();
  res.setHeader("content-type", "application/json");
  return res.status(200).send(body);
}
