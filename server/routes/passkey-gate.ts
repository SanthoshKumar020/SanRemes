// Passkey Gate routes: a risky action waits for the phone to sign its
// challenge. POST /api/passkey-gate/register { deviceId, publicKeyPem },
// POST /api/passkey-gate/request { action, detail, risk },
// POST /api/passkey-gate/approve { id, deviceId, signature },
// POST /api/passkey-gate/deny { id },
// GET /api/passkey-gate/status?id=, GET /api/passkey-gate/pending.
// The challenge is returned only to the requester and the phone notifier;
// the gate never stores a secret and clears each challenge on decision.
import { createPasskeyGate, type PasskeyGate } from "../passkey-gate.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface PasskeyGateRouteDeps {
  gate?: PasskeyGate;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createPasskeyGateRoutes(deps: PasskeyGateRouteDeps = {}): RouteHandler {
  const gate = deps.gate ?? createPasskeyGate();
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path === "/api/passkey-gate/pending" && method === "GET") {
      return json(res, 200, { pending: gate.pending() });
    }
    if (path === "/api/passkey-gate/status" && method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      const approval = gate.status(id);
      if (!approval) return json(res, 404, { error: "No approval has that id." });
      return json(res, 200, { approval });
    }
    if (path === "/api/passkey-gate/register" && method === "POST") {
      const body: unknown = await readBody(req, 8192);
      const record = isRecord(body) ? body : null;
      const deviceId = typeof record?.deviceId === "string" ? record.deviceId : "";
      const publicKeyPem = typeof record?.publicKeyPem === "string" ? record.publicKeyPem : "";
      if (!gate.registerDevice(deviceId, publicKeyPem)) return json(res, 400, { error: "That device id or public key cannot be registered." });
      return json(res, 200, { registered: true });
    }
    if (path === "/api/passkey-gate/request" && method === "POST") {
      const body: unknown = await readBody(req, 8192);
      const record = isRecord(body) ? body : null;
      const action = typeof record?.action === "string" ? record.action : "";
      const detail = typeof record?.detail === "string" ? record.detail : "";
      const risk = typeof record?.risk === "string" ? record.risk : "";
      try {
        const approval = gate.requestApproval({ action, detail, risk });
        return json(res, 200, { approval });
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : "the approval request was refused" });
      }
    }
    if (path === "/api/passkey-gate/approve" && method === "POST") {
      const body: unknown = await readBody(req, 8192);
      const record = isRecord(body) ? body : null;
      const id = typeof record?.id === "string" ? record.id : "";
      const deviceId = typeof record?.deviceId === "string" ? record.deviceId : "";
      const signature = typeof record?.signature === "string" ? record.signature : "";
      if (!gate.approve(id, deviceId, signature)) return json(res, 403, { error: "That signature does not approve the waiting challenge." });
      return json(res, 200, { approved: true });
    }
    if (path === "/api/passkey-gate/deny" && method === "POST") {
      const body: unknown = await readBody(req, 8192);
      const record = isRecord(body) ? body : null;
      const id = typeof record?.id === "string" ? record.id : "";
      if (!gate.deny(id)) return json(res, 404, { error: "No pending approval has that id." });
      return json(res, 200, { denied: true });
    }
    return PASS;
  };
}
