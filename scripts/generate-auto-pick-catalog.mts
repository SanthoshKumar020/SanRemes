// Generates server/auto-pick-catalog.json from the desktop gallery (src/lib/ready-bots.ts).
// Plain node has no tsconfig path mapping, so the client-only "@/lib/i18n" import in that file
// is resolved to a stub (scripts/auto-pick-alias-hooks.mts) before the gallery is imported.
// Re-run after any gallery change:
//   node --experimental-strip-types scripts/generate-auto-pick-catalog.mts
// Check freshness without writing:
//   node --experimental-strip-types scripts/generate-auto-pick-catalog.mts --check
import { readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

register("./auto-pick-alias-hooks.mts", import.meta.url);

const { READY_BOTS } = await import("../src/lib/ready-bots.ts");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outPath = join(root, "server", "auto-pick-catalog.json");
const rows = READY_BOTS.map((bot) => ({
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
