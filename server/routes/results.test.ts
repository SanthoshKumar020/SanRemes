import { mkdirSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "../config.ts";
import { json, readBody } from "../harness/http.ts";
import { closeMessageDb, closeMessageSearch, insertMessage } from "../message-db.ts";
import type { Message } from "../store.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createResultsRoutes } from "./results.ts";
import { dispatchRoutes } from "./table.ts";

const TABLE = "| order_id | product |\n| --- | --- |\n| 1001 | Mouse |";
const msg = (over: Partial<Message> & { id: string }): Message => ({
  role: "bot", kind: "text", at: 1, ...over,
} as unknown as Message);

let servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((one) => new Promise<void>((done) => one.close(() => done()))));
  await closeMessageSearch();
  closeMessageDb();
});
afterAll(async () => { await closeMessageSearch(); closeMessageDb(); });

async function serve(visibleThreads: string[], extraTables = 0) {
  await closeMessageSearch();
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  insertMessage("t1", msg({ id: "m1", at: 100, text: "Sales are in", dataResult: { botId: "bot-1", cardId: "c1", title: "Sales by product", kind: "table" } }));
  insertMessage("t1", msg({ id: "m2", at: 200, text: `Here is the tidy table:\n\n${TABLE}` }));
  insertMessage("t1", msg({ id: "m3", at: 300, text: "A plain reply." }));
  insertMessage("t1", msg({ id: "m4", at: 400, role: "user", text: TABLE }));
  insertMessage("t1", msg({ id: "m5", at: 500, text: "a | b" }));
  insertMessage("t1", msg({ id: "m6", at: 600, text: "", attachments: [{ kind: "file", path: "/files/report.pdf", mime: "application/pdf", name: "report.pdf" }] }));
  insertMessage("t2", msg({ id: "m7", at: 700, text: "Hidden sales", dataResult: { botId: "bot-2", cardId: "c2", title: "Hidden", kind: "table" } }));
  insertMessage("tg", msg({
    id: "m8", at: 800, text: "", from: { botId: "bot-2", name: "Bo", color: "blue" },
    attachments: [{ kind: "image", path: "/files/b.png", mime: "image/png", name: "b.png" }],
  }));
  for (let index = 0; index < extraTables; index++) {
    insertMessage("t1", msg({ id: `mx${index}`, at: 1000 + index * 10, text: `Extra table ${index}:\n\n${TABLE}` }));
  }
  const routes = [createResultsRoutes({
    store: {
      botByThread: (threadId: string) => threadId === "t1" ? { id: "bot-1", name: "Ada" } as never : threadId === "t2" ? { id: "bot-2", name: "Bo" } as never : null,
      groupByThread: (threadId: string) => threadId === "tg" ? { id: "g-1", name: "Room" } as never : undefined,
    },
    visible: () => ({ thread: (threadId: string) => visibleThreads.includes(threadId) }),
  })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    get: async (path: string) => {
      const res = await fetch(`${base}${path}`);
      return { status: res.status, body: await res.json() as { entries: Array<Record<string, unknown>> } };
    },
  };
}

describe("GET /api/results", () => {
  it("lists data, file, and table results across threads, newest first", async () => {
    const { get } = await serve(["t1", "t2", "tg"]);
    const { status, body } = await get("/api/results");
    expect(status).toBe(200);
    expect(body.entries.map((entry) => [entry.kind, entry.title, entry.detail])).toEqual([
      ["file", "b.png", "Room"],
      ["data", "Hidden", "Bo"],
      ["file", "report.pdf", "Ada"],
      ["table", "Here is the tidy table:", "Ada"],
      ["data", "Sales by product", "Ada"],
    ]);
    expect(body.entries[0]?.botId).toBe("g-1");
    expect(body.entries[0]?.resultBotId).toBe("bot-2");
    expect(body.entries[1]?.resultBotId).toBe("bot-2");
    expect(body.entries[4]?.resultBotId).toBe("bot-1");
    expect(body.entries[3]?.tableText).toContain("| 1001 | Mouse |");
  });

  it("keeps out threads the caller cannot see, plain replies, user lines, and pipe text without a table", async () => {
    const { get } = await serve(["t1", "tg"]);
    const { body } = await get("/api/results");
    expect(body.entries.map((entry) => entry.messageId)).toEqual(["m8", "m6", "m2", "m1"]);
    expect(JSON.stringify(body)).not.toContain("Hidden");
    const empty = await serve([]);
    expect((await empty.get("/api/results")).body.entries).toEqual([]);
  });

  it("passes other paths through", async () => {
    const { get } = await serve(["t1"]);
    expect((await get("/api/other")).status).toBe(404);
  });
});

describe("GET /api/results/library", () => {
  it("lists the whole list, past the shelf's ten, newest first", async () => {
    const { get } = await serve(["t1", "t2", "tg"], 12);
    const { status, body } = await get("/api/results/library");
    expect(status).toBe(200);
    expect(body.entries).toHaveLength(17);
    expect(body.entries[0]?.messageId).toBe("mx11");
    expect(body.entries[body.entries.length - 1]?.messageId).toBe("m1");
    expect((await get("/api/results")).body.entries).toHaveLength(10);
  });

  it("keeps out threads the caller cannot see", async () => {
    const { get } = await serve(["t1"], 12);
    const { body } = await get("/api/results/library");
    expect(body.entries.map((entry) => entry.messageId)).toEqual(
      [...Array.from({ length: 12 }, (_, index) => `mx${11 - index}`), "m6", "m2", "m1"],
    );
    expect(JSON.stringify(body)).not.toContain("Hidden");
  });
});
