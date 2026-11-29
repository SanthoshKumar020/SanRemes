// The owner-key aliases on the webhook receiver, on a real server with the
// fake engine: every alias answers, a fenced key gets 403, a wrong key 401,
// and a pending approval lists in approvals and needs-you.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { launchVerificationServer, runControlOmb, type VerificationServer } from "../scripts/control-sanremes.ts";
import { hostTimeout } from "./testing/host-timeout.ts";

let fixture: VerificationServer | undefined;
let socket: Socket | undefined;
afterEach(async () => {
  socket?.destroy();
  socket = undefined;
  await fixture?.close();
  fixture = undefined;
});

const appApi = (url: string) => async (method: string, path: string, body?: unknown, status?: number) => {
  const response = await fetch(url + path, { method, headers: { "content-type": "application/json", origin: url }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const value = await response.json() as any;
  if (status !== undefined) expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBe(status);
  else expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBeLessThan(300);
  return value;
};

const extCall = async (hooks: string, method: string, path: string, key: string, body?: unknown) => {
  const response = await fetch(hooks + path, { method, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json() as any };
};

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

it("answers the owner-key aliases, and refuses a fenced key and a wrong key", async () => {
  fixture = await launchVerificationServer({ ...process.env, FAKE_CLAUDE_VERSION: "2.1.284" });
  const { url, dataDir } = fixture.info;
  const api = appApi(url);
  const port = Number(new URL(url).port);
  const hooks = `http://127.0.0.1:${port + 1}`;
  const bot = (await runControlOmb(["new-bot", "--name", "Scout", "--url", url]) as any).bot;
  const on = await api("POST", `/api/bots/${bot.id}/bot-api`, { enabled: true });
  expect(await api("POST", `/api/bots/${bot.id}/bot-api/acts-as-owner`, { enabled: true })).toMatchObject({ actsAsOwner: true });
  const key = on.key as string;
  const ext = (method: string, path: string, body?: unknown) => extCall(hooks, method, path, key, body);

  expect((await ext("GET", "/hooks/api/bots")).body.bots.map((one: any) => one.id)).toContain(bot.id);
  expect((await ext("GET", "/hooks/api/systems")).body.systems).toEqual(expect.any(Array));
  expect((await ext("GET", "/hooks/api/bot-presets")).body.presets).toEqual(expect.any(Array));
  expect((await ext("GET", "/hooks/api/connectors/connected")).body).toMatchObject({ configured: false });
  expect((await ext("GET", "/hooks/api/connectors/catalog")).status).toBe(200);
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/images/status`)).status).toBe(200);
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/motion/status`)).status).toBe(200);
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/approvals`)).body).toEqual({ approvals: [] });
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/needs-you`)).body).toEqual({ items: [] });
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/memory`)).status).toBe(200);
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/memory/file?path=MEMORY.md`)).status).toBeLessThan(500);
  expect((await ext("POST", `/hooks/api/bots/${bot.id}/systems/attach`, { systemId: null })).body).toEqual({ ok: true });

  const created = await ext("POST", `/hooks/api/bots/${bot.id}/goals`, { title: "Ship the report" });
  expect(created.status).toBe(201);
  const goalId = created.body.id as string;
  expect((await ext("PATCH", `/hooks/api/bots/${bot.id}/goals/${goalId}`, { status: "done" })).body).toMatchObject({ id: goalId, status: "done" });
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/goals`)).body.goals).toEqual([expect.objectContaining({ id: goalId, status: "done" })]);
  expect((await api("GET", `/api/bots/${bot.id}/goals`)).goals).toEqual([expect.objectContaining({ id: goalId, status: "done" })]);

  const copy = await ext("POST", `/hooks/api/bots/${bot.id}/duplicate`, {});
  expect(copy.status).toBe(201);
  expect(copy.body.bot.name).toBe("Scout copy");
  const copyId = copy.body.bot.id as string;
  expect((await ext("DELETE", `/hooks/api/bots/${copyId}`)).status).toBe(200);

  const today = new Date().toISOString().slice(0, 10);
  const usage = await ext("GET", `/hooks/api/usage?from=${today}&to=${today}&groupBy=channel`);
  expect(usage.status).toBe(200);
  expect(usage.body.groupBy).toBe("channel");
  expect((await ext("GET", "/hooks/api/jobs")).status).toBe(200);
  expect((await ext("GET", "/hooks/api/jobs/tracker")).status).toBe(200);
  expect((await ext("GET", "/hooks/api/jobs/runs")).body).toEqual({ runs: [] });
  expect((await ext("POST", "/hooks/api/jobs/runs/nope/pause", {})).status).toBe(404);
  expect((await ext("POST", "/hooks/api/jobs/runs/nope/stop", {})).status).toBe(404);
  expect((await ext("GET", "/hooks/api/computers/frames")).status).toBe(200);
  expect((await ext("GET", "/hooks/api/mcp/servers")).body.servers).toEqual(expect.any(Array));
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/mcp-servers`)).body.servers).toEqual(expect.any(Array));
  expect((await ext("GET", "/hooks/api/activity")).status).toBe(200);
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/saved-steps`)).body).toEqual({ recipes: [] });
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/artifacts`)).body).toEqual({ artifacts: [] });
  const seen = await ext("POST", `/hooks/api/bots/${bot.id}/vision`, { imageBase64: PNG_BASE64, mime: "image/png" });
  expect(seen.status).toBe(200);
  expect(seen.body.ok).toBe(false);
  expect(typeof seen.body.reason).toBe("string");

  // A fenced key gets 403 on a bot route and 401 where no bot names it; a wrong key gets 401 everywhere.
  const other = (await runControlOmb(["new-bot", "--name", "Fenced", "--url", url]) as any).bot;
  const fenced = await api("POST", `/api/bots/${other.id}/bot-api`, { enabled: true });
  expect((await extCall(hooks, "GET", `/hooks/api/bots/${other.id}/approvals`, fenced.key)).status).toBe(403);
  expect((await extCall(hooks, "GET", "/hooks/api/bots", fenced.key)).status).toBe(403);
  expect((await extCall(hooks, "GET", "/hooks/api/bots", "bak_nothing")).status).toBe(401);
  expect(dataDir.length).toBeGreaterThan(0);
}, hostTimeout(120_000));

it("lists a pending approval and answers it once its turn ends", async () => {
  fixture = await launchVerificationServer({ ...process.env, FAKE_CLAUDE_VERSION: "2.1.284", FAKE_CLAUDE_MODE: "hang" });
  const { url, dataDir } = fixture.info;
  const api = appApi(url);
  const port = Number(new URL(url).port);
  const hooks = `http://127.0.0.1:${port + 1}`;
  const bot = (await runControlOmb(["new-bot", "--name", "Careful", "--url", url]) as any).bot;
  await api("PATCH", `/api/bots/${bot.id}`, { approvalMode: "ask" });
  const on = await api("POST", `/api/bots/${bot.id}/bot-api`, { enabled: true });
  expect(await api("POST", `/api/bots/${bot.id}/bot-api/acts-as-owner`, { enabled: true })).toMatchObject({ actsAsOwner: true });
  const key = on.key as string;
  const ext = (method: string, path: string, body?: unknown) => extCall(hooks, method, path, key, body);

  const dump = join(dataDir, "fake-claude-dump.json");
  const pending = extCall(hooks, "POST", `/hooks/api/bots/${bot.id}/messages`, key, { message: "Clean up the downloads folder", wait: 60 });
  await expect.poll(() => {
    try {
      return JSON.stringify(JSON.parse(readFileSync(dump, "utf8")).prompt ?? "").includes("Clean up the downloads folder");
    } catch {
      return false;
    }
  }, { timeout: hostTimeout(30_000) }).toBe(true);
  const launch = JSON.parse(readFileSync(dump, "utf8"));
  socket = connect(launch.mcpConfig.mcpServers.ogb.args.at(-1));
  await new Promise<void>((resolve, reject) => { socket!.once("connect", resolve); socket!.once("error", reject); });
  socket.write(`${JSON.stringify({ t: "ask", id: randomUUID(), tool: "Bash", input: { command: "ls ~/Downloads" } })}\n`);
  const stopped = await pending;
  expect(stopped).toMatchObject({ status: 202, body: { status: "needs_approval", thread: expect.any(String) } });
  const threadId = (stopped.body as { thread: string }).thread;

  const approvals = await ext("GET", `/hooks/api/bots/${bot.id}/approvals`);
  expect(approvals.status).toBe(200);
  expect(approvals.body.approvals).toEqual([expect.objectContaining({ threadId, requestType: "permission", tool: "Bash" })]);
  const requestId = approvals.body.approvals[0].requestId as string;
  const needs = await ext("GET", `/hooks/api/bots/${bot.id}/needs-you`);
  expect(needs.body.items.some((item: any) => item.kind === "question" && item.threadId === threadId)).toBe(true);

  // Answering the open card succeeds; answering it again reaches no live
  // turn, and the desktop route reports that as 200 with outcome unavailable.
  const answered = await ext("POST", `/hooks/api/bots/${bot.id}/approvals/${requestId}`, { behavior: "deny" });
  expect(answered).toMatchObject({ status: 200, body: { ok: true, outcome: "rejected" } });
  const again = await ext("POST", `/hooks/api/bots/${bot.id}/approvals/${requestId}`, { behavior: "deny" });
  expect(again).toMatchObject({ status: 200, body: { ok: true, outcome: "unavailable" } });
  expect((await ext("GET", `/hooks/api/bots/${bot.id}/approvals`)).body).toEqual({ approvals: [] });
}, hostTimeout(120_000));
