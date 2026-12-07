import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { SavedTemplatesStore, type SavedTemplateRecord } from "../saved-templates-store.ts";
import { createSavedTemplatesRoutes } from "./saved-templates.ts";
import { dispatchRoutes } from "./table.ts";

const entry = (over: Partial<SavedTemplateRecord> & { id: string }): SavedTemplateRecord => ({
  name: "Weekly finance review",
  kind: "system",
  targetId: "system-personal-finance",
  firstTask: "Ask me to attach the budget file.",
  outcome: "A weekly finance review",
  inputs: [{ id: "budget", kind: "file", label: "A budget file" }],
  sourceTemplateId: "weekly-finance-review",
  createdAt: 1000,
  ...over,
});

let servers: Server[] = [];
let dirs: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((done) => server.close(() => done()))));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function serve(store?: SavedTemplatesStore) {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-saved-templates-"));
  dirs.push(dataDir);
  const routes = [createSavedTemplatesRoutes({ store: store ?? new SavedTemplatesStore({ dataDir }) })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() as Record<string, any> };
  };
  return { call, dataDir };
}

describe("saved templates routes", () => {
  it("lists, saves, replaces by template, and deletes", async () => {
    const { call } = await serve();
    expect((await call("/api/saved-templates")).body).toEqual({ templates: [] });
    const first = entry({ id: "saved-a" });
    const saved = await call("/api/saved-templates", "POST", first);
    expect(saved.status).toBe(201);
    expect(saved.body).toMatchObject({ id: "saved-a", name: "Weekly finance review" });
    expect((await call("/api/saved-templates")).body.templates).toHaveLength(1);
    const second = await call("/api/saved-templates", "POST", entry({ id: "saved-b" }));
    expect(second.status).toBe(201);
    const listed = (await call("/api/saved-templates")).body.templates as SavedTemplateRecord[];
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe("saved-b");
    expect((await call("/api/saved-templates/saved-b", "DELETE")).body).toEqual({ ok: true });
    expect((await call("/api/saved-templates")).body).toEqual({ templates: [] });
    expect((await call("/api/saved-templates/saved-b", "DELETE")).status).toBe(404);
  });

  it("refuses a template without a name, step, outcome, or inputs", async () => {
    const { call } = await serve();
    expect((await call("/api/saved-templates", "POST", { id: "junk" })).status).toBe(400);
    expect((await call("/api/saved-templates", "POST", entry({ id: "saved-a", name: "" })))).toMatchObject({ status: 400 });
    expect((await call("/api/saved-templates")).body).toEqual({ templates: [] });
  });

  it("keeps templates in the data dir across store instances", async () => {
    const { call, dataDir } = await serve();
    await call("/api/saved-templates", "POST", entry({ id: "saved-a" }));
    const reopened = new SavedTemplatesStore({ dataDir });
    expect(reopened.list()).toHaveLength(1);
    expect(reopened.list()[0]?.id).toBe("saved-a");
  });

  it("passes other paths through", async () => {
    const { call } = await serve();
    expect((await call("/api/other")).status).toBe(404);
  });
});
