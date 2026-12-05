import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createPasskeyGate, PASSKEY_GATE_TTL_MS } from "./passkey-gate.ts";

function device() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    sign: (challengeBase64: string) => sign(null, Buffer.from(challengeBase64, "base64url"), privateKey).toString("base64"),
  };
}

const REQUEST = { action: "send email", detail: "Send the invoice to Acme", risk: "sends mail outside the team" };

describe("passkey-gate", () => {
  it("approves a risky action on a valid signed challenge", () => {
    const gate = createPasskeyGate();
    const phone = device();
    expect(gate.registerDevice("phone-1", phone.publicKeyPem)).toBe(true);
    const approval = gate.requestApproval(REQUEST);
    expect(approval.status).toBe("pending");
    expect(approval.expiresAt - approval.requestedAt).toBe(PASSKEY_GATE_TTL_MS);
    expect(gate.approve(approval.id, "phone-1", phone.sign(approval.challenge))).toBe(true);
    expect(gate.status(approval.id)?.status).toBe("approved");
    expect(gate.status(approval.id)?.challenge).toBe("");
  });

  it("rejects a signature from another key", () => {
    const gate = createPasskeyGate();
    const phone = device();
    const stranger = device();
    gate.registerDevice("phone-1", phone.publicKeyPem);
    const approval = gate.requestApproval(REQUEST);
    expect(gate.approve(approval.id, "phone-1", stranger.sign(approval.challenge))).toBe(false);
    expect(gate.status(approval.id)?.status).toBe("pending");
  });

  it("rejects approval from an unregistered device", () => {
    const gate = createPasskeyGate();
    const phone = device();
    const approval = gate.requestApproval(REQUEST);
    expect(gate.approve(approval.id, "phone-9", phone.sign(approval.challenge))).toBe(false);
  });

  it("rejects a replayed approval: the challenge is single-use", () => {
    const gate = createPasskeyGate();
    const phone = device();
    gate.registerDevice("phone-1", phone.publicKeyPem);
    const approval = gate.requestApproval(REQUEST);
    const signature = phone.sign(approval.challenge);
    expect(gate.approve(approval.id, "phone-1", signature)).toBe(true);
    expect(gate.approve(approval.id, "phone-1", signature)).toBe(false);
  });

  it("expires an approval past its window and refuses a late signature", () => {
    let at = 1000;
    const gate = createPasskeyGate({ now: () => at });
    const phone = device();
    gate.registerDevice("phone-1", phone.publicKeyPem);
    const approval = gate.requestApproval(REQUEST);
    at = 1000 + PASSKEY_GATE_TTL_MS + 1;
    expect(gate.sweepExpired()).toBe(1);
    expect(gate.approve(approval.id, "phone-1", phone.sign(approval.challenge))).toBe(false);
    expect(gate.status(approval.id)?.status).toBe("expired");
  });

  it("denies on request and notifies the phone notifier", async () => {
    const notified: string[] = [];
    const gate = createPasskeyGate({ notifier: { notify: (approval) => { notified.push(approval.action); } } });
    const approval = gate.requestApproval(REQUEST);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(notified).toEqual(["send email"]);
    expect(gate.deny(approval.id)).toBe(true);
    expect(gate.status(approval.id)?.status).toBe("denied");
    expect(gate.deny(approval.id)).toBe(false);
  });

  it("refuses a bad public key and an unusable request", () => {
    const gate = createPasskeyGate();
    expect(gate.registerDevice("phone-1", "not a key")).toBe(false);
    expect(() => gate.requestApproval({ action: "", detail: "x", risk: "y" })).toThrow("needs an action");
    expect(gate.status("no-such-id")).toBeNull();
    expect(gate.pending()).toEqual([]);
  });
});
