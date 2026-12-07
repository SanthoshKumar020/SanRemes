import { describe, expect, it, vi } from "vitest";

import type { HeadlessIo } from "./output.ts";
import { runHeadless } from "./main.ts";

type Rec = Record<string, any>;
const URL_ENV = { OPENSANREMES_URL: "http://127.0.0.1:19999" };

function harness() {
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  const request = vi.fn(async (path: string, init: RequestInit = {}) => {
    requests.push({ path, method: init.method ?? "GET", ...(init.body ? { body: JSON.parse(String(init.body)) } : {}) });
    if (path === "/api/bots?messages=0") {
      return { bots: [{ id: "lead", name: "Room Lead", threadId: "t0",
        tasks: [{ threadId: "t0", title: "Main" }, { threadId: "t1", title: "Launch" }, { threadId: "t2", title: "Old launch", archivedAt: 1_700_000_000_000 }] }], groups: [] };
    }
    if (path === "/api/bots/lead/tasks/t1" || path === "/api/bots/lead/tasks/t2") return { task: { threadId: path.split("/").at(-1) } };
    throw new Error(`unexpected path ${path}`);
  });
  const out: string[] = [];
  const err: string[] = [];
  const io: HeadlessIo = { out: (text) => out.push(text), err: (text) => err.push(text), readStdin: async () => "" };
  return { requests, request, io, out, err };
}

describe("sanremes threads archive and unarchive", () => {
  it("archives by id, with the timestamp the app stores, and reports the count", async () => {
    const { requests, request, io, out } = harness();
    expect(await runHeadless(["threads", "archive", "Room Lead", "t1", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    const patch = requests.find((call) => call.method === "PATCH");
    expect(patch?.path).toBe("/api/bots/lead/tasks/t1");
    expect(typeof (patch?.body as Rec)?.archivedAt).toBe("number");
    expect(JSON.parse(out[0]!)).toMatchObject({ ok: true, action: "archive", bot: { id: "lead", name: "Room Lead" }, threads: [{ id: "t1", title: "Launch" }] });
  });

  it("unarchives by id, with a null timestamp, and leaves the rest alone", async () => {
    const { requests, request, io, out } = harness();
    expect(await runHeadless(["threads", "unarchive", "Room Lead", "t2", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    const patch = requests.find((call) => call.method === "PATCH");
    expect(patch?.path).toBe("/api/bots/lead/tasks/t2");
    expect((patch?.body as Rec)?.archivedAt).toBeNull();
    expect(JSON.parse(out[0]!)).toMatchObject({ ok: true, action: "unarchive", threads: [{ id: "t2" }] });
    expect(requests.filter((call) => call.method === "PATCH")).toHaveLength(1);
  });

  it("dry-runs without touching the server, and refuses unknown conversations and missing ids", async () => {
    const { requests, request, io, out, err } = harness();
    expect(await runHeadless(["threads", "archive", "Room Lead", "t1", "--dry-run", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    expect(requests.filter((call) => call.method === "PATCH")).toHaveLength(0);
    expect(JSON.parse(out[0]!)).toMatchObject({ ok: true, dryRun: true, action: "archive" });
    expect(await runHeadless(["threads", "archive", "Room Lead", "nope", "--json"], { env: URL_ENV, io, request: request as any })).toBe(7);
    expect(JSON.parse(out[1]!)).toMatchObject({ ok: false, error: 'Room Lead has no conversation nope', exitCode: 7 });
    expect(await runHeadless(["threads", "archive", "Room Lead", "--json"], { env: URL_ENV, io, request: request as any })).toBe(2);
    expect(err).toHaveLength(0);
  });

  it("lists archived conversations marked, in JSON and in the table", async () => {
    const { request, io, out } = harness();
    expect(await runHeadless(["threads", "list", "Room Lead", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    expect(JSON.parse(out[0]!).threads).toEqual([
      { id: "t0", title: "Main", busy: false, active: true, archived: false, createdAt: null },
      { id: "t1", title: "Launch", busy: false, active: false, archived: false, createdAt: null },
      { id: "t2", title: "Old launch", busy: false, active: false, archived: true, createdAt: null },
    ]);
    const human = harness();
    expect(await runHeadless(["threads", "list", "Room Lead"], { env: URL_ENV, io: human.io, request: human.request as any })).toBe(0);
    expect(human.out.join("\n")).toContain("archived");
  });
});
