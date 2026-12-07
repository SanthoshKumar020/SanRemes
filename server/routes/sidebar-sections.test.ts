import { rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "../config.ts";
import { closeMessageDb } from "../message-db.ts";
import { Store } from "../store.ts";
import { TeamComputers } from "../team-computers.ts";
import { createSidebarSectionRoutes, storeRefusal } from "./sidebar-sections.ts";
import type { RouteContext } from "./table.ts";
import type { WireBot } from "../../shared/wire.ts";

beforeEach(() => {
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
});

describe("POST /api/sidebar-sections rejects a duplicate name in any case", () => {
  const post = async (name: string) => {
    const store = new Store(() => ({ instanceId: "claude", model: "claude-sonnet-5" }));
    store.createBot({ name: "Scout", section: "Sales" });
    const route = createSidebarSectionRoutes({
      store,
      teamComputers: new TeamComputers(join(DATA_DIR, "team-computers.json"), "test-environment"),
      maxBots: 100,
      assertTeamComputerChangeIdle: () => {},
      wireBot: (bot) => ({ id: bot.id }) as unknown as WireBot,
    });
    const sent: { status?: number; body?: unknown } = {};
    const url = new URL("/api/sidebar-sections", "http://127.0.0.1");
    await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url, path: url.pathname, method: "POST",
      auth: { kind: "loopback", scopes: ["admin"] } as RouteContext["auth"],
      readBody: (async () => ({ name, botIds: [] })) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sent.status = status; sent.body = value; }) as RouteContext["json"],
    });
    return sent;
  };

  it.each(["sales", "SALES", " sales "])("rejects %s when Sales exists", async (name) => {
    const { status, body } = await post(name);
    expect(status).toBe(409);
    expect(body).toEqual({ error: "A department with that name already exists", errorKey: "serverError.department.duplicate" });
  });

  it("creates a name that differs by more than case", async () => {
    const { status, body } = await post("Marketing");
    expect(status).toBe(200);
    expect(body).toMatchObject({ section: "Marketing" });
    expect((body as { sections: string[] }).sections).toContain("Marketing");
  });
});

describe("a department refusal the store words", () => {
  it("carries its key, with the store's English unchanged", () => {
    const store = new Store(() => ({ instanceId: "claude", model: "claude-sonnet-5" }));
    store.createBot({ name: "Scout", section: "Delivery" });
    const missing = store.deleteSection("Nowhere")!;
    expect(storeRefusal(store.renameSection("Nowhere", "Elsewhere")!)).toEqual(storeRefusal(missing));
    const badName = store.renameSection("Delivery", "Bad\u0001name")!;
    expect(storeRefusal(missing)).toEqual({ error: "No such department", errorKey: "serverError.department.notFound" });
    expect(storeRefusal(badName)).toEqual({
      error: "Department name must be 1 to 60 characters without control characters", errorKey: "serverError.department.nameRule",
    });
  });

  it("stays plain English when the app has no words for it", () => {
    expect(storeRefusal("A team with that name already exists")).toEqual({ error: "A team with that name already exists" });
  });
});
