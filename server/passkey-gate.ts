// Passkey Gate: a risky action waits for a passkey approval from the phone.
// The gate issues a one-time challenge; the phone signs it with the device
// key it registered, and the gate verifies that signature — a signed
// challenge-response, never a shared secret in chat. Challenge material is
// ephemeral: it lives only in memory, is cleared the moment the approval is
// decided, and expires. The phone side is a pluggable notifier: the gate
// calls it with the pending approval and forgets how the phone was reached,
// so no new phone transport or pairing flow is invented here — the only phone
// path in this tree is the existing Telegram connector, and a caller that has
// a chat id wires its sender in as the notifier. Without a notifier the
// approval simply waits for the existing approval-card / review-queue path.
import { createPublicKey, randomBytes, sign, verify } from "node:crypto";

/** An approval waits this long for the phone before it expires. */
export const PASSKEY_GATE_TTL_MS = 10 * 60_000;

export type PasskeyGateStatus = "pending" | "approved" | "denied" | "expired";

export interface PasskeyApprovalRequest {
  action: string;
  detail: string;
  risk: string;
}

export interface PasskeyApproval {
  id: string;
  action: string;
  detail: string;
  risk: string;
  challenge: string;
  deviceId: string | null;
  status: PasskeyGateStatus;
  requestedAt: number;
  expiresAt: number;
  decidedAt: number | null;
}

export interface PasskeyGateNotifier {
  notify(approval: PasskeyApproval): Promise<void> | void;
}

export interface PasskeyGateOptions {
  notifier?: PasskeyGateNotifier;
  ttlMs?: number;
  now?: () => number;
}

export interface PasskeyGate {
  registerDevice(deviceId: string, publicKeyPem: string): boolean;
  unregisterDevice(deviceId: string): boolean;
  requestApproval(request: PasskeyApprovalRequest): PasskeyApproval;
  approve(id: string, deviceId: string, signatureBase64: string): boolean;
  deny(id: string): boolean;
  status(id: string): PasskeyApproval | null;
  pending(): PasskeyApproval[];
  sweepExpired(now?: number): number;
}

function isUsable(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function publicView(approval: PasskeyApproval): PasskeyApproval {
  return { ...approval };
}

export function createPasskeyGate(options: PasskeyGateOptions = {}): PasskeyGate {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? PASSKEY_GATE_TTL_MS;
  const devices = new Map<string, string>();
  const approvals = new Map<string, PasskeyApproval & { challengeBytes: Buffer }>();

  function expireIfDue(approval: PasskeyApproval & { challengeBytes: Buffer }, at: number): void {
    if (approval.status === "pending" && approval.expiresAt <= at) {
      approval.status = "expired";
      approval.decidedAt = at;
      approval.challengeBytes.fill(0);
      approval.challenge = "";
    }
  }

  return {
    registerDevice(deviceId, publicKeyPem) {
      if (!isUsable(deviceId) || typeof publicKeyPem !== "string" || !publicKeyPem.includes("PUBLIC KEY")) return false;
      try {
        createPublicKey(publicKeyPem);
      } catch {
        return false;
      }
      devices.set(deviceId.trim(), publicKeyPem);
      return true;
    },
    unregisterDevice(deviceId) {
      return devices.delete(deviceId);
    },
    requestApproval(request) {
      if (!isUsable(request.action) || !isUsable(request.detail) || !isUsable(request.risk)) {
        throw new Error("an approval needs an action, a detail, and the risk");
      }
      if (request.action.length > 256 || request.detail.length > 2000 || request.risk.length > 1000) {
        throw new Error("the approval request is too long");
      }
      const at = now();
      const challengeBytes = randomBytes(32);
      const approval: PasskeyApproval & { challengeBytes: Buffer } = {
        id: `passkey-${challengeBytes.toString("hex").slice(0, 16)}`,
        action: request.action.trim(),
        detail: request.detail.trim(),
        risk: request.risk.trim(),
        challenge: challengeBytes.toString("base64url"),
        deviceId: null,
        status: "pending",
        requestedAt: at,
        expiresAt: at + ttlMs,
        decidedAt: null,
        challengeBytes,
      };
      approvals.set(approval.id, approval);
      if (options.notifier) {
        void Promise.resolve()
          .then(() => options.notifier!.notify(publicView(approval)))
          .catch(() => undefined);
      }
      return publicView(approval);
    },
    approve(id, deviceId, signatureBase64) {
      const approval = approvals.get(id);
      if (!approval) return false;
      expireIfDue(approval, now());
      if (approval.status !== "pending") return false;
      const publicKeyPem = devices.get(deviceId);
      if (!publicKeyPem) return false;
      let signature: Buffer;
      try {
        signature = Buffer.from(signatureBase64, "base64");
        if (signature.length === 0) return false;
      } catch {
        return false;
      }
      let valid = false;
      try {
        valid = verify(null, approval.challengeBytes, publicKeyPem, signature);
      } catch {
        return false;
      }
      if (!valid) return false;
      approval.status = "approved";
      approval.deviceId = deviceId;
      approval.decidedAt = now();
      approval.challengeBytes.fill(0);
      approval.challenge = "";
      return true;
    },
    deny(id) {
      const approval = approvals.get(id);
      if (!approval) return false;
      expireIfDue(approval, now());
      if (approval.status !== "pending") return false;
      approval.status = "denied";
      approval.decidedAt = now();
      approval.challengeBytes.fill(0);
      approval.challenge = "";
      return true;
    },
    status(id) {
      const approval = approvals.get(id);
      if (!approval) return null;
      expireIfDue(approval, now());
      return publicView(approval);
    },
    pending() {
      const at = now();
      const out: PasskeyApproval[] = [];
      for (const approval of approvals.values()) {
        expireIfDue(approval, at);
        if (approval.status === "pending") out.push(publicView(approval));
      }
      return out.sort((a, b) => a.requestedAt - b.requestedAt);
    },
    sweepExpired(at = now()) {
      let count = 0;
      for (const approval of approvals.values()) {
        const before = approval.status;
        expireIfDue(approval, at);
        if (before === "pending" && approval.status === "expired") count += 1;
      }
      return count;
    },
  };
}
