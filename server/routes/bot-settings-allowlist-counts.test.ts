import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { AdminActionRow } from "../admin-activity.ts";
import { CommandAllowlistStore } from "../command-allowlist.ts";
import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { createBotSettingsRoutes } from "./bot-settings.ts";
import { dispatchRoutes } from "./table.ts";

const servers: Server[] = [];
const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;

async function serve(canManage = true) {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-allowlist-counts-"));
  scratch.push(dataDir);
  const commandAllowlist = new CommandAllowlistStore(join(dataDir, "command-allowlist.json"));
  const recorded: Array<Record<string, unknown>> = [];
  const bot = { id: "bot-a", name: "Scout", threadId: "t1" };
  const routes = [createBotSettingsRoutes({
    store: { tasks: () => [] },
    registry: { get: () => ({ driverKind: "claudeAgent" }) },
    commandAllowlist,
    commandAllowlistDrivers: new Set(["claudeAgent"]),
    canManageCommandAllowlist: () => canManage,
    commandAllowlistResponse: (candidate: { id: string }) => ({ rules: commandAllowlist.list(candidate.id), context: { providerInstanceId: "claude", cwd: dataDir }, supported: true }),
    requestedTaskBot: () => bot,
    record: (_auth: RequestAuth, row: Omit<AdminActionRow, "at" | "actor">) => { recorded.push(row as Record<string, unknown>); },
  } as never)];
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
  return { call, dataDir, recorded };
}

const candidate = (dataDir: string) => ({ command: "git status --short", cwd: dataDir, providerInstanceId: "claude" });

describe("command allowlist counts and audit", () => {
  it("counts saved rules per bot, and records a save and a removal in the audit log", async () => {
    const { call, dataDir, recorded } = await serve();
    expect((await call("/api/bots/command-allowlist/counts")).body).toEqual({ counts: {} });
    const saved = await call("/api/bots/bot-a/command-allowlist", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(candidate(dataDir)),
    });
    expect(saved.status).toBe(200);
    expect((await call("/api/bots/command-allowlist/counts")).body).toEqual({ counts: { "bot-a": 1 } });
    expect(recorded).toEqual([
      { category: "bot", action: "bot.allowlist.add", target: { kind: "bot", id: "bot-a", name: "Scout" },
        after: { command: "git status --short", cwd: dataDir } },
    ]);
    const ruleId = ((saved.body.rules as Array<{ id: string }>)[0]!).id;
    const removed = await call(`/api/bots/bot-a/command-allowlist/${ruleId}`, { method: "DELETE" });
    expect(removed.status).toBe(200);
    expect((await call("/api/bots/command-allowlist/counts")).body).toEqual({ counts: {} });
    expect(recorded[1]).toEqual(
      { category: "bot", action: "bot.allowlist.remove", target: { kind: "bot", id: "bot-a", name: "Scout" },
        before: { command: "git status --short", cwd: dataDir } },
    );
  });

  it("refuses the counts to anyone who may not manage command permissions", async () => {
    const { call } = await serve(false);
    expect((await call("/api/bots/command-allowlist/counts")).status).toBe(403);
  });
});
