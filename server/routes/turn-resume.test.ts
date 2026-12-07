import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { recordStalledTurn } from "../turn-resume/resume.ts";
import { dispatchRoutes } from "./table.ts";
import { createTurnResumeRoutes } from "./turn-resume.ts";

const servers: Server[] = [];
const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

const auth = { kind: "session" } as unknown as RequestAuth;

async function serve() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-routes-"));
  scratch.push(dataDir);
  recordStalledTurn(dataDir, {
    threadId: "thread-1", botId: "bot-1", userText: "Summarize the inbox.",
    stalledAt: "2026-11-29T02:30:00.000Z", silentMs: 20 * 60_000, reason: "silent",
  });
  const routes = [createTurnResumeRoutes({ dataDir })];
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

describe("turn resume routes", () => {
  it("lists stalled turns, then resumes one and clears it", async () => {
    const { call } = await serve();
    const listed = await call("/api/turns/stalled");
    expect(listed.status).toBe(200);
    expect((listed.body.stalled as unknown[]).length).toBe(1);
    const resumed = await call("/api/turns/stalled/thread-1/resume", { method: "POST" });
    expect(resumed.status).toBe(200);
    expect(resumed.body.prompt as string).toContain("Summarize the inbox.");
    expect(resumed.body.prompt as string).toContain("went quiet for 20 minutes");
    const listedAgain = await call("/api/turns/stalled");
    expect((listedAgain.body.stalled as unknown[]).length).toBe(0);
    expect((await call("/api/turns/stalled/thread-1/resume", { method: "POST" })).status).toBe(404);
  });

  it("dismisses a stalled turn and reports a missing one", async () => {
    const { call } = await serve();
    expect((await call("/api/turns/stalled/thread-9/dismiss", { method: "POST" })).status).toBe(404);
    const dismissed = await call("/api/turns/stalled/thread-1/dismiss", { method: "POST" });
    expect(dismissed.status).toBe(200);
    expect(dismissed.body).toEqual({ ok: true });
    expect((await call("/api/turns/stalled")).body.stalled).toEqual([]);
  });

  it("refuses GET on the resume path", async () => {
    const { call } = await serve();
    expect((await call("/api/turns/stalled/thread-1/resume")).status).toBe(404);
  });
});
