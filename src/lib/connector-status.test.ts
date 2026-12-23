import { describe, expect, it } from "vitest";

import { connectPollVerdict, connectorStanding, connectorStandingLabel, newlyConnectedSlugs } from "./connector-status";

describe("connectorStanding", () => {
  it("is ready when configured, checked and not yet connected", () => {
    expect(connectorStanding({ phase: "ready", configured: true })).toEqual({ state: "ready" });
    expect(connectorStandingLabel("ready")).toBe("Ready");
  });

  it("is connecting while busy, pending, or still checking the inventory", () => {
    expect(connectorStanding({ busy: true }).state).toBe("connecting");
    expect(connectorStanding({ status: { connected: false, pending: true } })).toEqual({
      state: "connecting",
      reason: "Finish setup in your browser",
    });
    expect(connectorStanding({ phase: "loading", configured: true }).state).toBe("connecting");
    expect(connectorStandingLabel("connecting")).toBe("Connecting…");
  });

  it("is connected through an active account or an included app", () => {
    expect(connectorStanding({ status: { connected: true, accounts: [{ id: "a", status: "ACTIVE" }] } }).state).toBe("connected");
    expect(connectorStanding({ included: true }).state).toBe("connected");
    expect(connectorStandingLabel("connected")).toBe("Connected");
  });

  it("needs attention with the exact reason when signed out, expired, or the inventory failed", () => {
    expect(connectorStanding({ status: { connected: false, accounts: [{ id: "a", status: "EXPIRED" }] } })).toEqual({
      state: "needs-attention",
      reason: "Signed out. Reconnect to keep using it.",
    });
    expect(connectorStanding({ status: { connected: false, status: "FAILED" } })).toEqual({
      state: "needs-attention",
      reason: "Authorization expired. Try again.",
    });
    expect(connectorStanding({ phase: "error", configured: true }).state).toBe("needs-attention");
    expect(connectorStandingLabel("needs-attention")).toBe("Needs attention");
  });

  it("is unavailable with the exact reason when blocked or not configured", () => {
    expect(connectorStanding({ unavailableReason: "Self-host only for now." })).toEqual({
      state: "unavailable",
      reason: "Self-host only for now.",
    });
    const unconfigured = connectorStanding({ phase: "ready", configured: false });
    expect(unconfigured.state).toBe("unavailable");
    expect(unconfigured.reason).toContain("temporarily unavailable");
    expect(connectorStandingLabel("unavailable")).toBe("Unavailable — Coming soon");
  });

  it("keeps a working account connected even when another account needs reconnecting", () => {
    expect(connectorStanding({
      status: { connected: true, accounts: [{ id: "a", status: "ACTIVE" }, { id: "b", status: "EXPIRED" }] },
    }).state).toBe("connected");
  });
});

describe("connectPollVerdict", () => {
  it("waits, then ends recoverably on timeout or repeated failed reads", () => {
    expect(connectPollVerdict({ connected: true, tries: 99, failures: 99 })).toBe("connected");
    expect(connectPollVerdict({ connected: false, tries: 1, failures: 0 })).toBe("waiting");
    expect(connectPollVerdict({ connected: false, tries: 30, failures: 0 })).toBe("timed-out");
    expect(connectPollVerdict({ connected: false, tries: 3, failures: 3 })).toBe("unreachable");
  });
});

describe("newlyConnectedSlugs", () => {
  it("names only flips from a known disconnected read", () => {
    expect(newlyConnectedSlugs({ github: false, slack: true }, { github: true, slack: true, notion: true })).toEqual(["github"]);
    expect(newlyConnectedSlugs({}, { github: true })).toEqual([]);
    expect(newlyConnectedSlugs({ github: true }, { github: false })).toEqual([]);
  });
});
