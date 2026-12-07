import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import type { CalendarCall, CalendarCallManager } from "../calendar-calls.ts";
import { createCalendarCallRoutes, type CalendarCallRoutesDeps } from "./calendar-calls.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup(conflict?: string) {
  const calls: CalendarCall[] = [
    { id: "c1", botIds: ["b1", "b2"] } as CalendarCall,
    { id: "c2", botIds: ["b1"] } as CalendarCall,
  ];
  const manager = {
    list: vi.fn(() => [...calls]),
    get: vi.fn((id: string) => calls.find((call) => call.id === id) ?? null),
    create: vi.fn((input: unknown) => ({ id: "c3", ...(input as object) }) as CalendarCall),
    update: vi.fn((id: string, patch: unknown) => ({ ...calls.find((call) => call.id === id), ...(patch as object) }) as CalendarCall),
    remove: vi.fn((id: string) => id === "c1"),
  };
  const route = createCalendarCallRoutes({
    calendarCalls: () => manager as unknown as CalendarCallManager,
    audienceConflict: () => conflict ?? null,
    ensureRoom: (call) => ({ id: "g1", threadId: "t1", memberIds: call.botIds }) as unknown as ReturnType<CalendarCallRoutesDeps["ensureRoom"]>,
    groupForAuth: (_auth, group) => group,
    publicGroup: (group) => ({ id: group.id, threadId: group.threadId }) as unknown as ReturnType<CalendarCallRoutesDeps["publicGroup"]>,
    store: { messagesFor: vi.fn(() => [{ id: "m1", role: "bot" as const, kind: "text" as const, at: 1, text: "hi" }]) },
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
  return { manager, call };
}

describe("the scheduled-call routes", () => {
  it("lists the calls", async () => {
    const { call } = setup();
    const { answer } = await call("GET", "/api/calendar-calls");
    expect(answer![1]).toBe(200);
    expect((answer![2].calls as unknown[])).toHaveLength(2);
  });

  it("creates a call, and refuses one whose audience conflicts", async () => {
    const { answer } = await (await setup()).call("POST", "/api/calendar-calls", { botIds: ["b1"] });
    expect(answer![1]).toBe(201);
    expect(answer![2].call).toMatchObject({ id: "c3" });
    const refused = await setup("that audience is not shareable").call("POST", "/api/calendar-calls", {});
    expect(refused.answer![1]).toBe(400);
    expect(refused.answer![2]).toEqual({ error: "that audience is not shareable" });
  });

  it("opens a room for a multi-bot call, and refuses a single-bot one", async () => {
    const { call } = setup();
    const { answer } = await call("POST", "/api/calendar-calls/c1/room");
    expect(answer![1]).toBe(200);
    expect(answer![2].group).toMatchObject({ id: "g1", messages: [{ id: "m1" }] });
    expect((await call("POST", "/api/calendar-calls/c2/room")).answer![1]).toBe(400);
    expect((await call("POST", "/api/calendar-calls/nope/room")).answer![1]).toBe(404);
  });

  it("patches and removes a call", async () => {
    const { manager, call } = setup();
    expect((await call("PATCH", "/api/calendar-calls/c1", { title: "Standup" })).answer![1]).toBe(200);
    expect(manager.update).toHaveBeenCalledWith("c1", { title: "Standup" });
    expect((await call("PATCH", "/api/calendar-calls/nope", {})).answer![1]).toBe(404);
    expect((await call("DELETE", "/api/calendar-calls/c1")).answer![1]).toBe(200);
    expect((await call("DELETE", "/api/calendar-calls/c2")).answer![1]).toBe(404);
  });

  it("leaves every other calendar-call path to its own handler", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/calendar-calls/c1")).out).toBe(PASS);
    expect((await call("POST", "/api/calendar-calls/c1/room/extra")).out).toBe(PASS);
  });
});
