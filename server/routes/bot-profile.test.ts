import { writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import { soulFile, soulHash } from "../bot-folder.ts";
import type { VisibleSet } from "../bot-visibility.ts";
import { profileRevision } from "../profile-revision.ts";
import type { BotRecord, Store } from "../store.ts";
import { createBotProfileRoutes, type BotProfileRouteDeps } from "./bot-profile.ts";
import { PASS, type RouteContext } from "./table.ts";

const visible = {
  everything: true, filtersThreads: false,
  routineShown: () => true, group: () => true, bot: () => true, hides: () => false, thread: () => true,
} as unknown as VisibleSet;

function setup() {
  const bot = {
    id: "b1", name: "Ada", title: "", description: "", soul: "Be kind.",
    soulHash: soulHash("Be kind."), threadId: "t1",
    modelSelection: { instanceId: "e1", model: "m1" },
  } as unknown as BotRecord;
  const bots = new Map([[bot.id, bot]]);
  const broadcast = vi.fn();
  const store = {
    bot: (id: string) => bots.get(id),
    setSoul: vi.fn((id: string, soul: string) => {
      const found = bots.get(id);
      if (!found) return undefined;
      found.soul = soul;
      found.soulHash = soulHash(soul);
      return found;
    }),
    patchBot: vi.fn((id: string, patch: Record<string, unknown>) => {
      const found = bots.get(id);
      if (!found) return undefined;
      Object.assign(found, patch);
      return found;
    }),
  } as unknown as Store;
  const route = createBotProfileRoutes({
    store,
    visibleFor: () => visible,
    wireBot: (one) => ({ id: one.id, name: one.name }) as unknown as ReturnType<BotProfileRouteDeps["wireBot"]>,
    broadcast,
    previewSystemPrompt: () => ({ prompt: "You are Ada." }),
    botOverview: async () => ({ name: "Ada", routines: [] }),
  });
  const call = async (method: string, rawPath: string, body?: unknown) => {
    const json = vi.fn();
    const readBody = vi.fn(async () => body);
    const url = new URL(rawPath, "http://localhost");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse,
      url, path: url.pathname, method, auth: { kind: "loopback", scopes: ["admin", "client"] },
      json, readBody,
    } as unknown as RouteContext);
    return { out, answer: json.mock.calls[0] as [unknown, number, Record<string, unknown>] | undefined };
  };
  return { bot, store, broadcast, call };
}

describe("the bot profile routes", () => {
  it("answers a bot's soul, creating its mirror on first read", async () => {
    const { bot, call } = setup();
    const { answer } = await call("GET", "/api/bots/b1/soul");
    expect(answer![1]).toBe(200);
    expect(answer![2]).toMatchObject({ soul: "Be kind.", drift: false, revision: profileRevision(bot) });
    expect((await call("GET", "/api/bots/nope/soul")).answer![1]).toBe(404);
  });

  it("shows drift when the file on disk changed, and applies it", async () => {
    const { bot, call } = setup();
    await call("GET", "/api/bots/b1/soul");
    writeFileSync(soulFile("b1"), "Be kinder.");
    const drifted = await call("GET", "/api/bots/b1/soul");
    expect(drifted.answer![2]).toMatchObject({ drift: true, fileText: "Be kinder." });
    const applied = await call("POST", "/api/bots/b1/soul/apply-file", { expectedRevision: profileRevision(bot), fileText: "Be kinder." });
    expect(applied.answer![1]).toBe(200);
    expect(bot.soul).toBe("Be kinder.");
    expect(applied.answer![2].bot).toEqual({ id: "b1", name: "Ada" });
  });

  it("refuses an apply whose revision moved", async () => {
    const { bot, call } = setup();
    await call("GET", "/api/bots/b1/soul");
    writeFileSync(soulFile("b1"), "Be kinder.");
    const { answer } = await call("POST", "/api/bots/b1/soul/apply-file", { expectedRevision: "stale", fileText: "Be kinder." });
    expect(answer![1]).toBe(409);
    expect(bot.soul).toBe("Be kind.");
  });

  it("discards drift by rewriting the mirror from the record", async () => {
    const { bot, call } = setup();
    await call("GET", "/api/bots/b1/soul");
    writeFileSync(soulFile("b1"), "Be kinder.");
    const { answer } = await call("POST", "/api/bots/b1/soul/discard-file", { expectedRevision: profileRevision(bot), fileText: "Be kinder." });
    expect(answer![1]).toBe(200);
    expect(bot.soul).toBe("Be kind.");
    expect((await call("GET", "/api/bots/b1/soul")).answer![2]).toMatchObject({ drift: false });
  });

  it("answers the system prompt preview and the overview", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/bots/b1/system-prompt")).answer).toEqual([{}, 200, { prompt: "You are Ada." }]);
    expect((await call("GET", "/api/bots/b1/overview")).answer![2]).toEqual({ name: "Ada", routines: [] });
    expect((await call("GET", "/api/bots/nope/overview")).answer![1]).toBe(404);
  });

  it("answers history, and refuses a rollback for an unknown row", async () => {
    const { bot, call } = setup();
    const { answer } = await call("GET", "/api/bots/b1/history");
    expect(answer![1]).toBe(200);
    expect(Array.isArray(answer![2].rows)).toBe(true);
    expect(answer![2]).toMatchObject({ revision: profileRevision(bot) });
    const refused = await call("POST", "/api/bots/b1/history/rollback", { expectedRevision: profileRevision(bot), id: "nope" });
    expect(refused.answer![1]).toBe(400);
  });

  it("leaves every other bot profile path to its own handler", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/bots/b1/soul")).out).toBe(PASS);
    expect((await call("GET", "/api/bots/b1/history/rollback")).out).toBe(PASS);
  });
});
