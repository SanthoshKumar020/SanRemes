import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import type { AppConfig } from "../config.ts";
import type { BotRecord } from "../store.ts";
import { createBotCardRoutes, type BotCardRouteDeps } from "./bot-cards.ts";
import { PASS, type RouteContext } from "./table.ts";

const SEND_ID = "a1b2c3d4e5f6a7b8";

function setup(overrides: Partial<BotCardRouteDeps> = {}) {
  const cardMessage = { id: "card1", kind: "text", card: { answered: undefined } };
  const requestCard = { id: "card2", kind: "text", card: { requestId: "req1" } };
  const connectorMessage = {
    id: "conn1", kind: "connector",
    connector: { slug: "gmail", alias: "work", status: "authorizing", resumeKey: "rk1" },
  };
  const mcpMessage = {
    id: "conn2", kind: "connector",
    connector: { slug: "drive", alias: "work", status: "required", resumeKey: "rk2", source: "mcp" },
  };
  const messages = [cardMessage, requestCard, connectorMessage, mcpMessage];
  const patches: Array<[string, string, unknown]> = [];
  const owner = { messageId: "msg1" } as { messageId?: string; stopped?: boolean };
  const composio = {
    authorizeService: vi.fn(async () => ({ started: true })),
    connectionStatus: vi.fn(async () => ({ gmail: { accounts: [{ alias: "work", status: "active" }], status: "active" } })),
    normalizeAccountAlias: vi.fn((alias?: string) => alias ?? null),
  };
  const noteConnection = vi.fn();
  const connectionAdded = vi.fn();
  const settleCard = vi.fn();
  const maybeResume = vi.fn(() => true);
  const releaseCard = vi.fn();
  const stopTurn = vi.fn();
  const interruptThread = vi.fn(async () => {});
  const route = createBotCardRoutes({
    store: {
      messagesFor: vi.fn(() => [...messages]) as unknown as BotCardRouteDeps["store"]["messagesFor"],
      patchMessage: vi.fn((threadId: string, messageId: string, patch: unknown) => {
        patches.push([threadId, messageId, patch]);
        return { id: messageId, ...(patch as object) };
      }) as unknown as BotCardRouteDeps["store"]["patchMessage"],
    },
    requestedTaskBot: (botId) => ({ id: botId, threadId: "t1" }) as BotRecord,
    cloudHome: false,
    cloudCardRefusal: () => null,
    cardAnswerer: () => "person" as unknown as ReturnType<BotCardRouteDeps["cardAnswerer"]>,
    guardedSnapshot: () => ({ messageId: "msg1", activeLeafId: "leaf1", activeTurnId: "turn1", executionId: "exec1", phase: "waiting" as const }),
    directOwner: () => owner,
    stopRefusal: () => null,
    stoppedByPerson: vi.fn(),
    senderFor: () => undefined,
    stopTurn,
    freeStopping: () => vi.fn(),
    interruptThread,
    connectorMessage: (_botId, _threadId, messageId) => messages.find((m) => m.id === messageId) as unknown as ReturnType<BotCardRouteDeps["connectorMessage"]>,
    mcpSignInCards: { route: vi.fn(async () => ({ status: 200, body: { signedIn: true } })) },
    cfg: {} as AppConfig,
    composio: composio as unknown as BotCardRouteDeps["composio"],
    appRefusal: () => undefined,
    noteConnection,
    connectionAdded,
    settleCard,
    maybeResume,
    releaseCard,
    ...overrides,
  });
  const call = async (method: string, rawPath: string, body?: unknown, scopes: string[] = ["admin", "client"], authKind: string = "loopback") => {
    const json = vi.fn();
    const readBody = vi.fn(async () => body);
    const url = new URL(rawPath, "http://localhost");
    const out = await route({
      req: {} as IncomingMessage, res: { setHeader: vi.fn() } as unknown as ServerResponse,
      url, path: url.pathname, method, auth: { kind: authKind, scopes, session: { id: "s1", email: "a@b.c" } },
      json, readBody,
    } as unknown as RouteContext);
    return { out, answer: json.mock.calls[0] as [unknown, number, Record<string, unknown>] | undefined };
  };
  return { patches, owner, composio, noteConnection, connectionAdded, settleCard, maybeResume, releaseCard, stopTurn, interruptThread, call };
}

describe("the bot card routes", () => {
  it("answers a plain card and records who answered", async () => {
    const { patches, call } = setup();
    const { answer } = await call("PATCH", "/api/bots/b1/cards/card1", { threadId: "t1", answered: "yes" });
    expect(answer![1]).toBe(200);
    expect(patches[0][2]).toMatchObject({ card: expect.objectContaining({ answered: "yes", answeredBy: "person" }) });
  });

  it("refuses card patches that break the shape", async () => {
    const { call } = setup();
    expect((await call("PATCH", "/api/bots/b1/cards/nope", { threadId: "t1", answered: "yes" })).answer![1]).toBe(404);
    expect((await call("PATCH", "/api/bots/b1/cards/card2", { threadId: "t1", answered: "yes" })).answer![1]).toBe(409);
    expect((await call("PATCH", "/api/bots/b1/cards/card1", { threadId: "t1", answered: "yes", extra: 1 })).answer![1]).toBe(400);
    expect((await call("PATCH", "/api/bots/b1/cards/card1", { threadId: "t1", answered: 3 })).answer![1]).toBe(400);
    expect((await call("PATCH", "/api/bots/b1/cards/card1", "nope")).answer![1]).toBe(400);
  });

  it("refuses a card answer the cloud rules block", async () => {
    const { call } = setup({ cloudHome: true, cloudCardRefusal: () => "nope" });
    const { answer } = await call("PATCH", "/api/bots/b1/cards/card1", { threadId: "t1", answered: "yes" }, ["admin", "client"], "session");
    expect(answer![1]).toBe(403);
    expect(answer![2]).toEqual({ error: "nope" });
  });

  it("reads a request snapshot, and interrupts it by its exact lease", async () => {
    const { owner, stopTurn, interruptThread, call } = setup();
    const read = await call("GET", `/api/bots/b1/requests/${SEND_ID}?threadId=t1`);
    expect(read.answer![1]).toBe(200);
    expect(read.answer![2]).toMatchObject({ messageId: "msg1", phase: "waiting" });
    const stopped = await call("POST", `/api/bots/b1/requests/${SEND_ID}/interrupt`, {
      threadId: "t1", messageId: "msg1", expectedActiveLeafId: "leaf1", expectedTurnId: "turn1", expectedExecutionId: "exec1",
    });
    expect(stopped.answer![1]).toBe(200);
    expect(stopped.answer![2]).toEqual({ ok: true, outcome: "stopped" });
    expect(owner.stopped).toBe(true);
    expect(stopTurn).toHaveBeenCalled();
    expect(interruptThread).toHaveBeenCalledWith("b1", "t1");
  });

  it("rejects an interrupt whose snapshot moved, and one already settled", async () => {
    const { call } = setup();
    await expect(call("POST", `/api/bots/b1/requests/${SEND_ID}/interrupt`, {
      threadId: "t1", messageId: "msg1", expectedActiveLeafId: "other", expectedTurnId: "turn1", expectedExecutionId: "exec1",
    })).rejects.toMatchObject({ status: 409 });
    const settled = setup({ guardedSnapshot: () => ({ messageId: "msg1", activeLeafId: "leaf1", activeTurnId: "turn1", executionId: "exec1", phase: "settled" as const }) });
    await expect(settled.call("POST", `/api/bots/b1/requests/${SEND_ID}/interrupt`, {
      threadId: "t1", messageId: "msg1", expectedActiveLeafId: "leaf1", expectedTurnId: "turn1", expectedExecutionId: "exec1",
    })).rejects.toMatchObject({ status: 409 });
  });

  it("refuses an interrupt for an untracked request, and one that is not yours", async () => {
    const untracked = setup({ guardedSnapshot: () => ({ messageId: "msg1", activeLeafId: "leaf1", activeTurnId: "turn1", executionId: "exec1", phase: "untracked" as const }) });
    const { answer } = await untracked.call("POST", `/api/bots/b1/requests/${SEND_ID}/interrupt`, {
      threadId: "t1", messageId: "msg1", expectedActiveLeafId: "leaf1", expectedTurnId: "turn1", expectedExecutionId: "exec1",
    });
    expect(answer![1]).toBe(409);
    expect(answer![2]).toMatchObject({ code: "guarded_request_untracked" });
    const notYours = setup({ stopRefusal: () => "not yours" });
    const refused = await notYours.call("POST", `/api/bots/b1/requests/${SEND_ID}/interrupt`, {
      threadId: "t1", messageId: "msg1", expectedActiveLeafId: "leaf1", expectedTurnId: "turn1", expectedExecutionId: "exec1",
    });
    expect(refused.answer![1]).toBe(403);
    expect(refused.answer![2]).toMatchObject({ code: "stop_not_yours" });
  });

  it("routes an MCP sign-in card to the sign-in cards, and refuses a missing card", async () => {
    const { call } = setup();
    const { answer } = await call("POST", "/api/bots/b1/connector-cards/conn2/authorize", { threadId: "t1" });
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ signedIn: true });
    expect((await call("GET", "/api/bots/b1/connector-cards/nope/status?threadId=t1")).answer![1]).toBe(404);
  });

  it("authorizes an app card for an admin, and refuses a member", async () => {
    const { patches, noteConnection, connectionAdded, call } = setup();
    const { answer } = await call("POST", "/api/bots/b1/connector-cards/conn1/authorize", { threadId: "t1", alias: "work" });
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ started: true });
    expect(patches[0][2]).toMatchObject({ connector: expect.objectContaining({ status: "authorizing", alias: "work" }) });
    expect(noteConnection).toHaveBeenCalledWith("added");
    expect(connectionAdded).toHaveBeenCalledWith("gmail", null);
    const member = await call("POST", "/api/bots/b1/connector-cards/conn1/authorize", { threadId: "t1" }, ["client"]);
    expect(member.answer![1]).toBe(403);
  });

  it("refuses an authorize the managed policy blocks", async () => {
    const { call } = setup({ appRefusal: () => "Not allowed here." });
    const { answer } = await call("POST", "/api/bots/b1/connector-cards/conn1/authorize", { threadId: "t1" });
    expect(answer![1]).toBe(403);
    expect(answer![2]).toEqual({ error: "Not allowed here.", code: "managed_policy" });
  });

  it("reports a connected account, and resumes and dismisses a card", async () => {
    const { settleCard, maybeResume, releaseCard, call } = setup();
    const { answer } = await call("GET", "/api/bots/b1/connector-cards/conn1/status?threadId=t1");
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ connected: true, pending: false, status: "active" });
    expect(maybeResume).toHaveBeenCalledWith("t1", "rk1");
    expect(settleCard).toHaveBeenCalledWith("gmail", "work");
    expect((await call("POST", "/api/bots/b1/connector-cards/conn1/resume", { threadId: "t1" })).answer![2]).toEqual({ resumed: true });
    const dismissed = await call("POST", "/api/bots/b1/connector-cards/conn1/dismiss", { threadId: "t1" });
    expect(dismissed.answer![2]).toEqual({ dismissed: true });
    expect(releaseCard).toHaveBeenCalledWith("t1", "conn1", "The connection request was dismissed");
    const unresumed = setup({ maybeResume: () => false });
    expect((await unresumed.call("POST", "/api/bots/b1/connector-cards/conn1/resume", { threadId: "t1" })).answer![1]).toBe(409);
  });

  it("leaves every other bot card path to its own handler", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/bots/b1/cards/card1")).out).toBe(PASS);
    expect((await call("GET", "/api/bots/b1/connector-cards/conn1/extra?threadId=t1")).out).toBe(PASS);
  });
});
