import { rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "../config.ts";
import type { ModelSelection } from "../contracts.ts";
import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { Store } from "../store.ts";
import { createTaskRoutes, type TaskRouteDeps } from "./tasks.ts";
import { dispatchRoutes } from "./table.ts";

const sonnet: ModelSelection = { instanceId: "claude", model: "claude-sonnet-5" };
const servers: Server[] = [];

beforeEach(() => rmSync(DATA_DIR, { recursive: true, force: true }));
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

async function serve(store: Store, busy: Set<string> = new Set()): Promise<string> {
  const routes = [createTaskRoutes({
    store,
    cloudHome: false,
    desktopManaged: false,
    hostedWorkspace: false,
    hostedFullAccessRefusal: "",
    hostedModels: null,
    routines: () => null,
    coordinator: { cancelDirect: () => {} },
    handoffs: { forget: () => {} },
    skillReview: { dropThread: () => {} },
    threadStarters: { set: () => {} },
    titleRegenerations: new Set<string>(),
    directTurnGenerationByThread: new Map(),
    actorKey: () => "test",
    cloudOwnerSession: () => false,
    cloudThreadRefusal: () => null,
    sharedWorkspaceFullAccessEnabled: () => false,
    supportsApprovalMode: () => true,
    threadBusy: (_botId: unknown, threadId: string) => busy.has(threadId),
    broadcast: () => {},
    notificationListed: (() => false) as never,
    publicBot: ((bot: unknown) => bot) as never,
    wireBot: ((bot: unknown) => bot) as never,
    wireTask: ((task: unknown) => task) as never,
    pageSize: () => undefined,
    messagePage: (() => ({ messages: [] })) as never,
    checkedModelSelection: (() => ({ ok: true, selection: sonnet })) as never,
    checkedTaskModelSwitch: (() => ({ ok: true })) as never,
    threadTitleGate: (() => ({ ok: false, refusal: "unused" })) as never,
    generateThreadTitle: async () => null,
    settleDirectFollowup: () => {},
    clearTurnDigestState: () => {},
    revokeInternalCapabilitiesForThread: () => {},
    stagedSkillCleanupsForThread: () => [],
    rejectDeletedThreadSkillStages: () => {},
    modelSwitched: () => {},
    modelSwitch: {
      runningTurnInstance: () => null,
      engineSwitchNeedsAsk: () => false,
      language: () => undefined,
    },
  } as unknown as TaskRouteDeps)];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      const auth: RequestAuth = { kind: "loopback", scopes: ["admin"] } as RequestAuth;
      const handled = await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody });
      if (!handled) json(res, 404, { from: "inline routes" });
    } catch (error) {
      json(res, 500, { error: String(error) });
    }
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const patch = (base: string, botId: string, threadId: string, body: unknown) => fetch(`${base}/api/bots/${botId}/tasks/${threadId}`, {
  method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

function fixture() {
  const store = new Store(() => sonnet);
  const bot = store.createBot({ name: "Ada" });
  const thread = store.createTask(bot.id, "Work")!.threadId;
  return { store, bot, thread };
}

describe("PATCH /api/bots/:botId/tasks/:threadId accessMode", () => {
  it("sets Restricted on an idle thread and persists it on the task", async () => {
    const { store, bot, thread } = fixture();
    const base = await serve(store);
    const response = await patch(base, bot.id, thread, { accessMode: "restricted" });
    expect(response.status).toBe(200);
    expect(store.taskByThread(bot.id, thread)?.accessMode).toBe("restricted");
  });

  it("switches back to Full", async () => {
    const { store, bot, thread } = fixture();
    const base = await serve(store);
    await patch(base, bot.id, thread, { accessMode: "restricted" });
    const response = await patch(base, bot.id, thread, { accessMode: "full" });
    expect(response.status).toBe(200);
    expect(store.taskByThread(bot.id, thread)?.accessMode).toBe("full");
  });

  it("refuses an unknown mode", async () => {
    const { store, bot, thread } = fixture();
    const base = await serve(store);
    const response = await patch(base, bot.id, thread, { accessMode: "ask" });
    expect(response.status).toBe(400);
    expect(store.taskByThread(bot.id, thread)?.accessMode).toBeUndefined();
  });

  it("refuses while the thread is busy", async () => {
    const { store, bot, thread } = fixture();
    const base = await serve(store, new Set([thread]));
    const response = await patch(base, bot.id, thread, { accessMode: "restricted" });
    expect(response.status).toBe(409);
    expect(store.taskByThread(bot.id, thread)?.accessMode).toBeUndefined();
  });

  it("404s for an unknown thread", async () => {
    const { store, bot } = fixture();
    const base = await serve(store);
    const response = await patch(base, bot.id, "no-such-thread", { accessMode: "restricted" });
    expect(response.status).toBe(404);
  });
});
