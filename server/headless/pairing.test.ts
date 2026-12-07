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
      return { bots: [{ id: "lead", name: "Room Lead", threadId: "t0", tasks: [] }], groups: [] };
    }
    if (path === "/api/bots/lead/bot-api") {
      return { pairing: { enabled: true,
        pending: [{ code: "K7QX2MPB", channel: "telegram", senderId: "111", label: "Ana", createdAt: "2026-11-02T10:00:00.000Z", expiresAt: "2026-11-02T11:00:00.000Z" }],
        senders: [{ channel: "telegram", senderId: "222", label: "Bo", pairedAt: "2026-11-02T09:00:00.000Z" }] } };
    }
    if (path === "/api/bots/lead/bot-api/pairing/approve") {
      const body = JSON.parse(String(init.body ?? "{}")) as Rec;
      if (body.code !== "K7QX2MPB") throw new Error("SanRemes API error (404): {\"error\":\"No pairing request with that code\"}");
      return { paired: { channel: "telegram", senderId: "111", label: "Ana", pairedAt: "2026-11-02T10:05:00.000Z" } };
    }
    if (path === "/api/bots/lead/bot-api/pairing/revoke") return { ok: true };
    throw new Error(`unexpected path ${path}`);
  });
  const out: string[] = [];
  const err: string[] = [];
  const io: HeadlessIo = { out: (text) => out.push(text), err: (text) => err.push(text), readStdin: async () => "" };
  return { requests, request, io, out, err };
}

describe("sanremes pairing list, approve and revoke", () => {
  it("lists the waiting codes and the paired senders, in JSON and in the table", async () => {
    const { request, io, out } = harness();
    expect(await runHeadless(["pairing", "list", "Room Lead", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    expect(JSON.parse(out[0]!).pairing).toMatchObject({ enabled: true, pending: [{ code: "K7QX2MPB" }], senders: [{ senderId: "222" }] });
    const human = harness();
    expect(await runHeadless(["pairing", "list", "Room Lead"], { env: URL_ENV, io: human.io, request: human.request as any })).toBe(0);
    expect(human.out.join("\n")).toContain("K7QX2MPB");
    expect(human.out.join("\n")).toContain("Bo");
  });

  it("approves by code and reports who was paired; a wrong code is a refusal", async () => {
    const { requests, request, io, out } = harness();
    expect(await runHeadless(["pairing", "approve", "Room Lead", "K7QX2MPB", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    expect(requests.find((call) => call.method === "POST")?.body).toEqual({ code: "K7QX2MPB" });
    expect(JSON.parse(out[0]!)).toMatchObject({ paired: { senderId: "111", label: "Ana" } });
    const human = harness();
    expect(await runHeadless(["pairing", "approve", "Room Lead", "K7QX2MPB"], { env: URL_ENV, io: human.io, request: human.request as any })).toBe(0);
    expect(human.out.join("\n")).toContain("Paired Ana");
    const wrong = harness();
    expect(await runHeadless(["pairing", "approve", "Room Lead", "NOPE", "--json"], { env: URL_ENV, io: wrong.io, request: wrong.request as any })).not.toBe(0);
  });

  it("revokes by channel and sender, and names what is missing", async () => {
    const { requests, request, io, out } = harness();
    expect(await runHeadless(["pairing", "revoke", "Room Lead", "telegram", "222", "--json"], { env: URL_ENV, io, request: request as any })).toBe(0);
    expect(requests.find((call) => call.method === "POST")?.body).toEqual({ channel: "telegram", senderId: "222" });
    expect(JSON.parse(out[0]!)).toMatchObject({ ok: true, channel: "telegram", senderId: "222" });
    expect(await runHeadless(["pairing", "revoke", "Room Lead", "telegram", "--json"], { env: URL_ENV, io, request: request as any })).toBe(2);
    expect(await runHeadless(["pairing", "list"], { env: URL_ENV, io, request: request as any })).toBe(2);
  });
});
