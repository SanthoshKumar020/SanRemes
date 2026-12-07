import { rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DATA_DIR } from "../config.ts";
import type { ModelSelection, ProviderInstance } from "../contracts.ts";
import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { requiredScope } from "../request-auth.ts";
import { Store } from "../store.ts";
import type { EffortLevel } from "../../shared/wire.ts";
import { createTaskRoutes, type TaskRouteDeps } from "./tasks.ts";
import { dispatchRoutes } from "./table.ts";

const sonnet: ModelSelection = { instanceId: "claude", model: "claude-sonnet-5" };
const opus: ModelSelection = { instanceId: "claude", model: "claude-opus-5" };
const codex: ModelSelection = { instanceId: "codex", model: "gpt-5-codex" };
const servers: Server[] = [];

beforeEach(() => rmSync(DATA_DIR, { recursive: true, force: true }));
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
});

const known = new Map<string, ModelSelection>([
  ["claude/claude-sonnet-5", sonnet],
  ["claude/claude-opus-5", opus],
  ["codex/gpt-5-codex", codex],
]);

interface SwitchHarness {
  busy?: Set<string>;
  modelSwitched?: (...args: unknown[]) => void;
  runningTurnInstance?: (botId: string, threadId: string) => ProviderInstance | null | undefined;
  engineSwitchNeedsAsk?: () => boolean;
  switchModel?: (threadId: string, model: string, effort?: EffortLevel) => Promise<"switched" | "refused">;
}

async function serve(store: Store, options: SwitchHarness = {}): Promise<string> {
  const switchModel = options.switchModel ?? (async () => "switched" as const);
  const live = {
    instanceId: "claude",
    models: { default: "claude-sonnet-5", options: [
      { id: "claude-sonnet-5", label: "Claude Sonnet 5", effortLevels: ["low", "high"] },
      { id: "claude-opus-5", label: "Claude Opus 5", effortLevels: ["low"] },
    ] },
    adapter: { switchModel },
  } as unknown as ProviderInstance;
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
    threadBusy: (_botId: unknown, threadId: string) => options.busy?.has(threadId) ?? false,
    broadcast: () => {},
    notificationListed: (() => false) as never,
    publicBot: ((bot: unknown) => bot) as never,
    wireBot: ((bot: unknown) => bot) as never,
    wireTask: ((task: unknown) => task) as never,
    pageSize: () => undefined,
    messagePage: (() => ({ messages: [] })) as never,
    checkedModelSelection: ((raw: unknown) => {
      const value = raw as ModelSelection;
      const found = value && known.get(`${value.instanceId}/${value.model}`);
      return found
        ? { ok: true, selection: { instanceId: value.instanceId, model: value.model, ...(value.effort ? { effort: value.effort } : {}), ...(value.variant ? { variant: value.variant } : {}) } }
        : { ok: false, status: 400, error: "unknown model" };
    }) as never,
    checkedTaskModelSwitch: (() => ({ ok: true })) as never,
    threadTitleGate: (() => ({ ok: false, refusal: "unused" })) as never,
    generateThreadTitle: async () => null,
    settleDirectFollowup: () => {},
    clearTurnDigestState: () => {},
    revokeInternalCapabilitiesForThread: () => {},
    stagedSkillCleanupsForThread: () => [],
    rejectDeletedThreadSkillStages: () => {},
    modelSwitched: options.modelSwitched ?? (() => {}),
    modelSwitch: {
      runningTurnInstance: options.runningTurnInstance ?? (() => live),
      engineSwitchNeedsAsk: options.engineSwitchNeedsAsk ?? (() => false),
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

const post = (base: string, botId: string, threadId: string, body: unknown = {}) => fetch(`${base}/api/bots/${botId}/tasks/${threadId}/switch-model`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

function fixture() {
  const store = new Store(() => sonnet);
  const bot = store.createBot({ name: "Ada" });
  const thread = store.createTask(bot.id, "Work")!.threadId;
  return { store, bot, thread };
}

function activityLines(store: Store, threadId: string): string[] {
  return store.messagesFor(threadId)
    .filter((message) => message.kind === "activity")
    .map((message) => message.tool?.name ?? "");
}

describe("POST /api/bots/:botId/tasks/:threadId/switch-model", () => {
  it("is client-scoped, like the task PATCH", () => {
    expect(requiredScope("POST", "/api/bots/bot-1/tasks/thread-1/switch-model")).toBe("client");
  });

  it("404s for an unknown thread", async () => {
    const { store, bot } = fixture();
    const base = await serve(store);
    const response = await post(base, bot.id, "no-such-thread", { modelSelection: opus });
    expect(response.status).toBe(404);
  });

  it("switches an idle thread for its next turn and leaves the bot default alone", async () => {
    const { store, bot, thread } = fixture();
    const modelSwitched = vi.fn();
    const base = await serve(store, { modelSwitched });
    const response = await post(base, bot.id, thread, { modelSelection: opus });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ applied: "next-turn", selection: opus, effortDropped: false });
    expect(store.projectBotForTask(bot.id, thread)?.modelSelection).toEqual(opus);
    expect(store.bot(bot.id)?.modelSelection).toEqual(sonnet);
    expect(modelSwitched).toHaveBeenCalledWith(bot.id, thread, sonnet, opus, false);
    expect(activityLines(store, thread)).toEqual(["notice: Switched to Claude Opus 5; the next turn will use it."]);
  });

  it("switches a running turn live when its engine takes it", async () => {
    const { store, bot, thread } = fixture();
    const switchModel = vi.fn(async () => "switched" as const);
    const base = await serve(store, { busy: new Set([thread]), switchModel });
    const response = await post(base, bot.id, thread, { modelSelection: opus });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ applied: "live", selection: opus, effortDropped: false });
    expect(switchModel).toHaveBeenCalledWith(thread, "claude-opus-5", undefined);
    expect(store.projectBotForTask(bot.id, thread)?.modelSelection).toEqual(opus);
    expect(activityLines(store, thread)).toEqual(["notice: Switched to Claude Opus 5 mid-task; the running turn continues on it."]);
  });

  it("queues the switch when the running engine refuses it", async () => {
    const { store, bot, thread } = fixture();
    const switchModel = vi.fn(async () => "refused" as const);
    const base = await serve(store, { busy: new Set([thread]), switchModel });
    const response = await post(base, bot.id, thread, { modelSelection: opus });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ applied: "next-turn", selection: opus, effortDropped: false });
    expect(switchModel).toHaveBeenCalledWith(thread, "claude-opus-5", undefined);
    expect(store.projectBotForTask(bot.id, thread)?.modelSelection).toEqual(opus);
    expect(activityLines(store, thread)).toEqual(["notice: Switched to Claude Opus 5; the next turn will use it."]);
  });

  it("queues a switch to another engine without calling the running one", async () => {
    const { store, bot, thread } = fixture();
    const switchModel = vi.fn(async () => "switched" as const);
    const base = await serve(store, { busy: new Set([thread]), switchModel });
    const response = await post(base, bot.id, thread, { modelSelection: codex });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ applied: "next-turn", selection: codex, effortDropped: false });
    expect(switchModel).not.toHaveBeenCalled();
  });

  it("drops an effort the new model does not offer", async () => {
    const { store, bot, thread } = fixture();
    const switchModel = vi.fn(async () => "switched" as const);
    const base = await serve(store, { busy: new Set([thread]), switchModel });
    const response = await post(base, bot.id, thread, { modelSelection: { ...opus, effort: "high" } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ applied: "live", selection: opus, effortDropped: true });
    expect(switchModel).toHaveBeenCalledWith(thread, "claude-opus-5", undefined);
  });

  it("is a no-op when the thread is already on that model", async () => {
    const { store, bot, thread } = fixture();
    const switchModel = vi.fn(async () => "switched" as const);
    const modelSwitched = vi.fn();
    const base = await serve(store, { busy: new Set([thread]), switchModel, modelSwitched });
    const response = await post(base, bot.id, thread, { modelSelection: sonnet });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ applied: "live", selection: sonnet, effortDropped: false });
    expect(switchModel).not.toHaveBeenCalled();
    expect(modelSwitched).not.toHaveBeenCalled();
    expect(activityLines(store, thread)).toEqual([]);
  });

  it("refuses an engine switch that needs Ask", async () => {
    const { store, bot, thread } = fixture();
    const base = await serve(store, { busy: new Set([thread]), engineSwitchNeedsAsk: () => true });
    const response = await post(base, bot.id, thread, { modelSelection: codex });
    expect(response.status).toBe(400);
    expect(store.projectBotForTask(bot.id, thread)?.modelSelection).toEqual(sonnet);
    expect(activityLines(store, thread)).toEqual([]);
  });
});
