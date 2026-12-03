import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createCalendarAgenda, createConnectorAgendaReader } from "../calendar-agenda.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createCalendarAgendaRoutes } from "./calendar-agenda.ts";
import { PASS, type RouteContext } from "./table.ts";

const FIXTURE_AGENDA = JSON.stringify([
  { eventId: "evt-1", summary: "Standup", event_starts_at: "2026-12-03T09:30:00+05:30", event_ends_at: "2026-12-03T10:00:00+05:30", status: "confirmed" },
]);

function setup(exec?: () => Promise<{ stdout: string }>) {
  const dir = mkdtempSync(join(tmpdir(), "agenda-routes-"));
  const agenda = createCalendarAgenda({
    reader: createConnectorAgendaReader({
      cli: "fixture-cli",
      exec: exec ?? (async () => ({ stdout: FIXTURE_AGENDA })),
    }),
    dataDir: dir,
    now: () => new Date("2026-12-03T08:00:00+05:30"),
  });
  const route = createCalendarAgendaRoutes({ agenda });
  let body: unknown;
  const call = async (method: string, path: string, payload?: unknown) => {
    body = payload;
    const sent: { status?: number; body?: unknown } = {};
    const url = new URL(path, "http://127.0.0.1");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url, path: url.pathname, method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth, readBody: (async () => body) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sent.status = status; sent.body = value; }) as RouteContext["json"],
    });
    return { out, ...sent };
  };
  return { call };
}

describe("calendar-agenda routes", () => {
  it("returns today with outcomes merged", async () => {
    const { call } = setup();
    const day = await call("GET", "/api/calendar-agenda/today");
    expect(day.status).toBe(200);
    const events = (day.body as { events: { id: string; outcome: unknown }[] }).events;
    expect(events.map((event) => event.id)).toEqual(["evt-1"]);
    expect(events[0]?.outcome).toBeNull();
  });

  it("records an outcome and reads it back on today", async () => {
    const { call } = setup();
    const recorded = await call("POST", "/api/calendar-agenda/outcome", { eventId: "evt-1", outcome: "done" });
    expect(recorded.status).toBe(200);
    const day = await call("GET", "/api/calendar-agenda/today");
    const events = (day.body as { events: { outcome: string }[] }).events;
    expect(events[0]?.outcome).toBe("done");
  });

  it("refuses a bad outcome with plain words", async () => {
    const { call } = setup();
    const refused = await call("POST", "/api/calendar-agenda/outcome", { eventId: "evt-1", outcome: "later" });
    expect(refused.status).toBe(400);
    expect((refused.body as { error: string }).error).toContain("done, interrupted or cancelled");
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/calendar-agenda/nope")).out).toBe(PASS);
  });

  it("reports a failed connector read as a 502", async () => {
    const { call } = setup(async () => { throw new Error("down"); });
    const day = await call("GET", "/api/calendar-agenda/today");
    expect(day.status).toBe(502);
    expect((day.body as { error: string }).error).toContain("Google Calendar could not be reached");
  });
});
