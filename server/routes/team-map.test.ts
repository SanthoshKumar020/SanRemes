import type { ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import type { LiveHandoffEdge } from "../coordinator.ts";
import { createTeamMapRoutes, type TeamMapRouteDeps } from "./team-map.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup() {
  const store = {
    bots: [
      { id: "b1", hidden: false },
      { id: "b2", hidden: false },
      { id: "b3", hidden: true },
    ],
    groups: [
      { id: "g1", dm: true, memberIds: ["b1", "b2"], threadId: "t1", createdAt: 100 },
      { id: "g2", dm: true, memberIds: ["b1", "b3"], threadId: "t2", createdAt: 200 },
      { id: "g3", dm: false, memberIds: ["b1", "b2"], threadId: "t3", createdAt: 300 },
    ],
  };
  const edges: LiveHandoffEdge[] = [
    { sourceBotId: "b1", targetBotId: "b2", state: "queued", threadId: "t1" },
    { sourceBotId: "b2", targetBotId: "b1", state: "running", threadId: "t1", groupId: "g1" },
    { sourceBotId: "b1", targetBotId: "b3", state: "queued", threadId: "t2" },
  ];
  const deps: TeamMapRouteDeps = {
    store: store as unknown as TeamMapRouteDeps["store"],
    visibleFor: () => ({ bot: (id: string) => id !== "b3", group: () => true }),
    liveEdges: () => edges,
    lastRowAt: (threadId: string) => (threadId === "t1" ? 500 : undefined),
  };
  const route = createTeamMapRoutes(deps);
  const call = async (method: string, path: string) => {
    const json = vi.fn();
    const out = await route({
      req: {} as never, res: {} as ServerResponse,
      url: new URL(path, "http://localhost"), path, method,
      auth: { kind: "loopback", scopes: ["admin", "client"] },
      json, readBody: vi.fn(),
    } as unknown as RouteContext);
    return { out, answer: json.mock.calls[0] as [unknown, number, Record<string, unknown>] | undefined };
  };
  return { call };
}

describe("the team map route", () => {
  it("answers the visible bots' DM collaborations and live handoffs", async () => {
    const { call } = setup();
    const { answer } = await call("GET", "/api/team-map");
    expect(answer![1]).toBe(200);
    expect(answer![2].collaborations).toEqual([
      { groupId: "g1", botIds: ["b1", "b2"], lastAt: 500 },
    ]);
    expect(answer![2].queued).toEqual([
      { sourceBotId: "b1", targetBotId: "b2", threadId: "t1" },
    ]);
    expect(answer![2].running).toEqual([
      { sourceBotId: "b2", targetBotId: "b1", threadId: "t1", groupId: "g1" },
    ]);
  });

  it("leaves every other path to its own handler", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/team-map")).out).toBe(PASS);
    expect((await call("GET", "/api/team-map/extra")).out).toBe(PASS);
  });
});
