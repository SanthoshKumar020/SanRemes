#!/usr/bin/env -S node --experimental-strip-types
// model-sync CLI: fleet-wide provider + model presets over HTTP, against
// a local server only. The server URL must be passed explicitly and must
// be loopback; this script never talks to a server it merely found.
import { parseArgs } from "node:util";

const HELP = `model-sync — fleet-wide provider + model presets (server/routes/model-sync.ts)

  node --experimental-strip-types scripts/model-sync.ts --url http://127.0.0.1:PORT list
  node --experimental-strip-types scripts/model-sync.ts --url http://127.0.0.1:PORT apply <preset-id>
  node --experimental-strip-types scripts/model-sync.ts --url http://127.0.0.1:PORT assign <bot-id> <main|auxiliary|sub-agent>
  node --experimental-strip-types scripts/model-sync.ts --url http://127.0.0.1:PORT activate <preset-id>

--url may also come from SANREMES_URL. Only loopback URLs are accepted.`;

function fail(message: string): never {
  console.error(`model-sync: ${message}`);
  process.exit(1);
}

function serverUrl(): string {
  const { values } = parseArgs({ options: { url: { type: "string" } }, allowPositionals: true });
  const raw = values.url ?? process.env.SANREMES_URL ?? "";
  if (!raw.trim()) fail("pass --url http://127.0.0.1:PORT (or set SANREMES_URL)");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    fail(`${raw} is not a URL`);
  }
  if (url.protocol !== "http:" || (url.hostname !== "127.0.0.1" && url.hostname !== "localhost")) {
    fail("only a loopback server URL is accepted");
  }
  return url.origin;
}

async function call(url: string, path: string, method: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { "content-type": "application/json", origin: url },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const parsed: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = parsed && typeof parsed === "object" && typeof (parsed as { error?: unknown }).error === "string" ? (parsed as { error: string }).error : `HTTP ${response.status}`;
    fail(error);
  }
  return parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function main(): Promise<void> {
  const { positionals } = parseArgs({ options: { url: { type: "string" } }, allowPositionals: true });
  const url = serverUrl();
  const [command, first, second] = positionals;
  if (command === "list" || command === undefined) {
    const status = await call(url, "/api/model-sync", "GET");
    if (!isRecord(status)) fail("the server did not answer with a status");
    const presets = Array.isArray(status.presets) ? status.presets : [];
    console.log(`Active preset: ${String(status.activePresetId)}`);
    for (const preset of presets) {
      if (!isRecord(preset) || !isRecord(preset.roles)) continue;
      const roles = Object.entries(preset.roles).map(([role, entry]) => `${role}=${isRecord(entry) ? `${String(entry.provider)}/${String(entry.model)}` : "?"}`).join(", ");
      console.log(`- ${String(preset.id)} (${String(preset.name)}): ${roles}`);
    }
    const bots = Array.isArray(status.bots) ? status.bots : [];
    const assignments = isRecord(status.assignments) ? status.assignments : {};
    for (const bot of bots) {
      if (!isRecord(bot)) continue;
      console.log(`  bot ${String(bot.name)} (${String(bot.id)}): ${String(bot.model)} — role ${String(assignments[String(bot.id)] ?? "main")}`);
    }
    return;
  }
  if (command === "apply") {
    if (!first) fail("apply needs a preset id");
    const result = await call(url, "/api/model-sync/apply", "POST", { presetId: first });
    if (!isRecord(result) || !Array.isArray(result.applications)) fail("the server did not answer with applications");
    for (const entry of result.applications) {
      if (!isRecord(entry)) continue;
      console.log(`${String(entry.botName)} (${String(entry.role)}): ${String(entry.provider)}/${String(entry.model)} — ${String(entry.status)}${entry.reason ? ` (${String(entry.reason)})` : ""}`);
    }
    return;
  }
  if (command === "assign") {
    if (!first || !second) fail("assign needs a bot id and a role");
    const result = await call(url, "/api/model-sync/assign", "POST", { botId: first, role: second });
    if (!isRecord(result)) fail("the server did not answer");
    console.log(`${String(result.botId)} is now role ${String(result.role)}.`);
    return;
  }
  if (command === "activate") {
    if (!first) fail("activate needs a preset id");
    const result = await call(url, "/api/model-sync/active", "POST", { presetId: first });
    if (!isRecord(result) || !isRecord(result.preset)) fail("the server did not answer with a preset");
    console.log(`Active preset: ${String(result.preset.id)} (${String(result.preset.name)}). Apply it to change the fleet.`);
    return;
  }
  console.error(HELP);
  process.exit(1);
}

await main();
