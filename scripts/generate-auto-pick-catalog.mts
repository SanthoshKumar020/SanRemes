// Generates server/auto-pick-catalog.json from the desktop gallery (src/lib/agency-bots).
// The server cannot import the gallery directly: src/lib/ready-bots.ts uses the client-only @ alias and
// extensionless imports, which the server's NodeNext typecheck rejects. Re-run after any gallery change:
//   node --experimental-strip-types scripts/generate-auto-pick-catalog.mts
// Check freshness without writing:
//   node --experimental-strip-types scripts/generate-auto-pick-catalog.mts --check
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { AGENCY_READY_BOTS } from "../src/lib/agency-bots/index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(root, "server", "auto-pick-catalog.json");
const rows = AGENCY_READY_BOTS.map((bot) => ({
  id: bot.id,
  name: bot.name,
  title: bot.title,
  description: bot.description,
  soul: bot.soul,
  tryAsking: bot.tryAsking,
  category: bot.category,
}));
const json = `[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`;

if (process.argv.includes("--check")) {
  const existing = readFileSync(outPath, "utf8");
  if (existing !== json) {
    console.error("auto-pick catalog is stale: re-run scripts/generate-auto-pick-catalog.mts");
    process.exit(1);
  }
  console.log(`auto-pick catalog is current (${rows.length} bots).`);
} else {
  writeFileSync(outPath, json);
  console.log(`wrote ${outPath} (${rows.length} bots).`);
}
