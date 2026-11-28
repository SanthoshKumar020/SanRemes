import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { SystemsStore } from "../systems/store.ts";
import { PREBUILT_SYSTEMS } from "../systems/prebuilt.ts";
import { dispatchRoutes } from "./table.ts";
import { createRegistryRoutes } from "./registry.ts";

const servers: Server[] = [];
const scratch: string[] = [];
const previousSkillsDir = process.env.SANREMES_SKILLS_DIR;

beforeEach(() => {
  process.env.SANREMES_SKILLS_DIR = mkdtempSync(join(tmpdir(), "sanremes-registry-bundled-"));
  scratch.push(process.env.SANREMES_SKILLS_DIR);
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
  if (previousSkillsDir === undefined) delete process.env.SANREMES_SKILLS_DIR;
  else process.env.SANREMES_SKILLS_DIR = previousSkillsDir;
});

const auth = { kind: "session" } as unknown as RequestAuth;

function writeSkill(root: string, id: string, version: string, dependsOn?: Array<{ id: string; version: string }>): void {
  const directory = join(root, id);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "manifest.json"), JSON.stringify({
    id, name: id, version, description: `${id} skill.`,
    defaultEnabled: true, triggerTerms: [id], requiredCapabilities: [],
    ...(dependsOn ? { dependsOn } : {}),
  }));
  writeFileSync(join(directory, "SKILL.md"), `---\nname: ${id}\ndescription: ${id} skill.\n---\nDo it.\n`);
}

async function serve() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-registry-routes-"));
  scratch.push(dataDir);
  writeSkill(process.env.SANREMES_SKILLS_DIR!, "ffmpeg", "1.4.0");
  writeSkill(join(dataDir, "skills-library"), "shorts", "0.3.0", [{ id: "ffmpeg", version: "^1.0.0" }]);
  writeSkill(join(dataDir, "skills-library"), "ghost", "0.1.0", [{ id: "missing-skill", version: "*" }]);
  const routes = [createRegistryRoutes({ systems: new SystemsStore({ dataDir }), dataDir })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${base}${path}`, init);
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  return { call };
}

describe("registry routes", () => {
  it("lists Systems and Skills with versions, sources and dependencies", async () => {
    const { call } = await serve();
    const listed = await call("/api/registry");
    expect(listed.status).toBe(200);
    const entries = listed.body.entries as Array<Record<string, unknown>>;
    expect(entries.some((entry) => entry.kind === "system" && entry.version === "1.0.0")).toBe(true);
    expect(entries).toContainEqual(expect.objectContaining({ kind: "skill", id: "ffmpeg", version: "1.4.0", source: "bundled" }));
    expect(entries).toContainEqual(expect.objectContaining({
      kind: "skill", id: "shorts", source: "user",
      dependsOn: [{ kind: "skill", id: "ffmpeg", version: "^1.0.0" }],
    }));
    const problems = listed.body.problems as Array<Record<string, unknown>>;
    expect(problems).toEqual([expect.objectContaining({ issue: "missing-dependency", entryId: "ghost" })]);
  });

  it("reports health and fetches one entry, and refuses writes", async () => {
    const { call } = await serve();
    const health = await call("/api/registry/health");
    expect(health.status).toBe(200);
    expect(health.body.total).toBe(PREBUILT_SYSTEMS.length + 3);
    expect((health.body.problems as unknown[]).length).toBe(1);
    const one = await call("/api/registry/skill/ffmpeg");
    expect(one.status).toBe(200);
    expect((one.body.entry as Record<string, unknown>).version).toBe("1.4.0");
    expect((await call("/api/registry/skill/nope")).status).toBe(404);
    expect((await call("/api/registry", { method: "POST" })).status).toBe(404);
  });
});
