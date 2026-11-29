import { describe, expect, it } from "vitest";

import { allowlistCount, botDayCaps, botSafetySummary, type DayCapState } from "./safety-dashboard";

const base = {
  approvalMode: "ask" as const, autoApprove: undefined, alwaysAllow: undefined,
  composio: undefined, connectorScopes: undefined, outbound: undefined,
};

describe("botSafetySummary", () => {
  it("reads the approval mode, outbound rule, app grants and standing approvals off the bot", () => {
    const summary = botSafetySummary({
      ...base,
      approvalMode: "full",
      outbound: { policy: "allow" },
      connectorScopes: { apps: { gmail: "write", github: "read" } },
      alwaysAllow: ["key-a", "key-b"],
    });
    expect(summary).toEqual({ approvalMode: "full", outboundAsks: false, apps: { kind: "some", count: 2 }, standingApprovals: 2 });
  });

  it("asks outbound by default below Full access, and reports no apps when app access is off", () => {
    const summary = botSafetySummary({ ...base, composio: false });
    expect(summary.outboundAsks).toBe(true);
    expect(summary.apps).toEqual({ kind: "none" });
  });

  it("reports all apps when no per-app scope is stored, and none when the scope is empty", () => {
    expect(botSafetySummary(base).apps).toEqual({ kind: "all" });
    expect(botSafetySummary({ ...base, connectorScopes: { apps: {} } }).apps).toEqual({ kind: "none" });
  });

  it("lets Full access send without asking unless the bot's own rule says ask", () => {
    expect(botSafetySummary({ ...base, approvalMode: "full" }).outboundAsks).toBe(false);
    expect(botSafetySummary({ ...base, approvalMode: "full", outbound: { policy: "ask" } }).outboundAsks).toBe(true);
  });
});

const cap = (over: Partial<DayCapState>): DayCapState => ({
  scope: "bot", botId: "b1", period: "day", unit: "usd", limit: 5, used: 1, percent: 20, warn: false, reached: false, resetsAt: 0, ...over,
});

describe("botDayCaps", () => {
  it("keeps only the bot's own day caps, dollars first", () => {
    const caps = [
      cap({ unit: "tokens", limit: 8000 }),
      cap({ scope: "server", botId: undefined }),
      cap({ botId: "b2" }),
      cap({ period: "month" }),
      cap({ unit: "usd" }),
    ];
    expect(botDayCaps("b1", caps).map((entry) => entry.unit)).toEqual(["usd", "tokens"]);
    expect(botDayCaps("b1", null)).toEqual([]);
  });

  it("tells an unknown allowlist count from zero", () => {
    expect(allowlistCount(null, "b1")).toBeNull();
    expect(allowlistCount({}, "b1")).toBe(0);
    expect(allowlistCount({ b1: 3 }, "b1")).toBe(3);
  });
});
