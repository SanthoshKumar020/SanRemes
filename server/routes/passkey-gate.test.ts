import { generateKeyPairSync, sign } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { createPasskeyGate } from "../passkey-gate.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createPasskeyGateRoutes } from "./passkey-gate.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup() {
  const gate = createPasskeyGate();
  const route = createPasskeyGateRoutes({ gate });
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

describe("passkey-gate routes", () => {
  it("registers a device, requests, and approves with a signature", async () => {
    const { call } = setup();
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    expect((await call("POST", "/api/passkey-gate/register", { deviceId: "phone-1", publicKeyPem })).status).toBe(200);
    const requested = await call("POST", "/api/passkey-gate/request", { action: "send email", detail: "Send the invoice", risk: "sends mail outside the team" });
    expect(requested.status).toBe(200);
    const approval = (requested.body as { approval: { id: string; challenge: string } }).approval;
    const signature = sign(null, Buffer.from(approval.challenge, "base64url"), privateKey).toString("base64");
    const approved = await call("POST", "/api/passkey-gate/approve", { id: approval.id, deviceId: "phone-1", signature });
    expect(approved.status).toBe(200);
    const status = await call("GET", `/api/passkey-gate/status?id=${approval.id}`);
    expect((status.body as { approval: { status: string } }).approval.status).toBe("approved");
  });

  it("refuses a bad signature and an unknown approval", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/passkey-gate/approve", { id: "nope", deviceId: "phone-1", signature: "AA==" })).status).toBe(403);
    expect((await call("GET", "/api/passkey-gate/status?id=nope")).status).toBe(404);
    expect((await call("POST", "/api/passkey-gate/register", { deviceId: "phone-1", publicKeyPem: "junk" })).status).toBe(400);
  });

  it("lists pending approvals and denies one", async () => {
    const { call } = setup();
    await call("POST", "/api/passkey-gate/request", { action: "delete file", detail: "Delete old.db", risk: "deletes data" });
    const pending = await call("GET", "/api/passkey-gate/pending");
    expect((pending.body as { pending: unknown[] }).pending).toHaveLength(1);
    const id = (pending.body as { pending: { id: string }[] }).pending[0]!.id;
    expect((await call("POST", "/api/passkey-gate/deny", { id })).status).toBe(200);
    expect((await call("GET", "/api/passkey-gate/pending")).body).toEqual({ pending: [] });
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/passkey-gate/nope")).out).toBe(PASS);
  });
});
