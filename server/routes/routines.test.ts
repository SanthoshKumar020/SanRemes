import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import type { VisibleSet } from "../bot-visibility.ts";
import type { RoutineModelChecks } from "../routine-input.ts";
import type { Routine, RoutineManager } from "../routines.ts";
import { createRoutineRoutes, type RoutineRoutesDeps } from "./routines.ts";
import { PASS, type RouteContext } from "./table.ts";

const visible = {
  everything: true, filtersThreads: false,
  routineShown: () => true, group: () => true, bot: () => true, hides: () => false, thread: () => true,
} as unknown as VisibleSet;

function setup(overrides: Partial<RoutineRoutesDeps> = {}) {
  const routines: Routine[] = [
    { id: "r1", name: "Standup", botId: "b1" } as Routine,
  ];
  const manager = {
    listRoutines: vi.fn(() => [...routines]),
    listRuns: vi.fn(() => [{ id: "run1", routineId: "r1", status: "settled" }]),
    occurrences: vi.fn(() => []),
    create: vi.fn((input: unknown) => ({ id: "r2", ...(input as object) }) as Routine),
    update: vi.fn((id: string, patch: unknown) => ({ ...routines.find((r) => r.id === id), ...(patch as object), id }) as Routine),
    remove: vi.fn((id: string) => id === "r1"),
    runNow: vi.fn((id: string) => (id === "r1" ? { id: "run9", routineId: "r1" } : null)),
    wakeHold: vi.fn(() => ({ hold: true })),
    markAllSeen: vi.fn(() => []),
    cancelRun: vi.fn(async (id: string) => (id === "run1" ? { id, status: "cancelled" } : null)),
    markSeen: vi.fn((id: string) => (id === "run1" ? { id, seenAt: 1 } : null)),
  };
  const notedRuns: string[] = [];
  const route = createRoutineRoutes({
    routines: () => manager as unknown as RoutineManager,
    visibleFor: () => visible,
    hiddenRoutineTarget: () => null,
    teamRoutines: {
      bodyRefusal: () => null,
      justMe: (_auth: unknown, body: unknown) => body,
    } as unknown as RoutineRoutesDeps["teamRoutines"],
    standInRefusal: () => null,
    routineModelChecks: {
      check: () => ({ ok: true, selection: { instanceId: "e1", model: "m1" } }),
      bot: () => null,
      engineSwitchNeedsAsk: () => false,
    } as unknown as RoutineModelChecks,
    withWriter: (_writer, work) => work(),
    actorKey: () => "person:a",
    cloudRoutineAuthors: null,
    cloudOwnerSession: () => false,
    cloudOwnerPerson: () => false,
    cloudOwnerKey: null,
    moveFrozen: () => false,
    noteOwnerStartedRun: (id) => { notedRuns.push(id); },
    cloudHome: false,
    cloudTeam: false,
    ...overrides,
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
  return { manager, notedRuns, call };
}

describe("the routine routes", () => {
  it("lists routines with their runs and limits", async () => {
    const { call } = setup();
    const { answer } = await call("GET", "/api/routines");
    expect(answer![1]).toBe(200);
    expect(answer![2].routines).toEqual([{ id: "r1", name: "Standup", botId: "b1" }]);
    expect(answer![2].runs).toEqual([{ id: "run1", routineId: "r1", status: "settled" }]);
    expect(answer![2]).toHaveProperty("runLimits");
  });

  it("creates a routine", async () => {
    const { manager, call } = setup();
    const { answer } = await call("POST", "/api/routines", { name: "New" });
    expect(answer![1]).toBe(201);
    expect(answer![2].routine).toMatchObject({ id: "r2", name: "New" });
    expect(manager.create).toHaveBeenCalledWith({ name: "New" });
  });

  it("refuses a create the team rules block", async () => {
    const { call } = setup({
      teamRoutines: {
        bodyRefusal: () => ({ status: 404, error: "not yours" }),
        justMe: (_auth: unknown, body: unknown) => body,
      } as unknown as RoutineRoutesDeps["teamRoutines"],
    });
    const { answer } = await call("POST", "/api/routines", { name: "New" });
    expect(answer![1]).toBe(404);
    expect(answer![2]).toEqual({ error: "not yours" });
  });

  it("answers the wake hold, and runs a routine now", async () => {
    const { notedRuns, call } = setup();
    expect((await call("GET", "/api/routines/wake")).answer).toEqual([{}, 200, { hold: true }]);
    const { answer } = await call("POST", "/api/routines/r1/run");
    expect(answer![1]).toBe(201);
    expect(answer![2]).toEqual({ run: { id: "run9", routineId: "r1" } });
    expect(notedRuns).toEqual(["run9"]);
    expect((await call("POST", "/api/routines/nope/run")).answer![1]).toBe(404);
  });

  it("patches and removes a routine", async () => {
    const { manager, call } = setup();
    const { answer } = await call("PATCH", "/api/routines/r1", { name: "Renamed" });
    expect(answer![1]).toBe(200);
    expect(answer![2].routine).toMatchObject({ id: "r1", name: "Renamed" });
    expect(manager.update).toHaveBeenCalledWith("r1", { name: "Renamed" });
    expect((await call("DELETE", "/api/routines/r1")).answer![1]).toBe(200);
    expect((await call("DELETE", "/api/routines/nope")).answer![1]).toBe(404);
  });

  it("patches a routine's run limit and overlap choice", async () => {
    const { manager, call } = setup();
    const { answer } = await call("PATCH", "/api/routines/r1", { timeoutMinutes: 45, overlap: "queue" });
    expect(answer![1]).toBe(200);
    expect(answer![2].routine).toMatchObject({ id: "r1", timeoutMinutes: 45, overlap: "queue" });
    expect(manager.update).toHaveBeenCalledWith("r1", { timeoutMinutes: 45, overlap: "queue" });
  });

  it("marks runs seen and cancels one", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/routine-runs/seen-all")).answer![1]).toBe(200);
    expect((await call("POST", "/api/routine-runs/run1/seen")).answer![2]).toEqual({ run: { id: "run1", seenAt: 1 } });
    expect((await call("POST", "/api/routine-runs/run1/cancel")).answer![2]).toEqual({ run: { id: "run1", status: "cancelled" } });
    expect((await call("POST", "/api/routine-runs/nope/seen")).answer![1]).toBe(404);
  });

  it("leaves every other routine path to its own handler", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/routines/r1/run")).out).toBe(PASS);
    expect((await call("GET", "/api/routine-runs/run1")).out).toBe(PASS);
  });
});
