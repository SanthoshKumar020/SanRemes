import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { SystemsStore } from "../systems/store.ts";
import { PREBUILT_SYSTEMS } from "../systems/prebuilt.ts";
import { dispatchRoutes } from "./table.ts";
import { createSystemsRoutes } from "./systems.ts";

const servers: Server[] = [];
const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

const auth = { kind: "session" } as unknown as RequestAuth;

async function serve() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-systems-routes-"));
  scratch.push(dataDir);
  const routes = [createSystemsRoutes({ store: new SystemsStore({ dataDir }) })];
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

const draft = {
  name: "Draft",
  description: "",
  objective: "Test.",
  instructions: "Do the test thing.",
  contextSources: [],
  outputFormat: { kind: "text" },
  allowedTools: [],
};

describe("systems routes", () => {
  it("lists the prebuilt Systems, then creates, edits, duplicates and deletes one", async () => {
    const { call } = await serve();
    const listed = await call("/api/systems");
    expect(listed.status).toBe(200);
    expect((listed.body.systems as unknown[]).length).toBe(PREBUILT_SYSTEMS.length);
    const created = await call("/api/systems", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(draft),
    });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    const updated = await call(`/api/systems/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...draft, name: "Draft 2" }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body.version).toBe(2);
    const copy = await call(`/api/systems/${id}/duplicate`, { method: "POST" });
    expect(copy.status).toBe(201);
    expect((copy.body.name as string)).toBe("Draft 2 copy");
    expect((await call(`/api/systems/${id}`, { method: "DELETE" })).status).toBe(200);
    expect((await call(`/api/systems/${id}`, { method: "DELETE" })).status).toBe(404);
  });

  it("rejects a create without a name", async () => {
    const { call } = await serve();
    const res = await call("/api/systems", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...draft, name: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("sets a bot default and attaches a thread, then resolves them", async () => {
    const { call } = await serve();
    expect((await call("/api/systems/defaults", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ botId: "bot-1", systemId: "system-job-application" }),
    })).status).toBe(200);
    expect((await call("/api/systems/attach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ threadId: "thread-1", systemId: "system-code-review" }),
    })).status).toBe(200);
    const resolved = await call("/api/systems/resolve?botId=bot-1&threadId=thread-1");
    expect((resolved.body.system as Record<string, unknown>).id).toBe("system-code-review");
    const fallback = await call("/api/systems/resolve?botId=bot-1&threadId=thread-2");
    expect((fallback.body.system as Record<string, unknown>).id).toBe("system-job-application");
    expect((await call("/api/systems/defaults", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ botId: "bot-1", systemId: "missing" }),
    })).status).toBe(404);
  });
});
