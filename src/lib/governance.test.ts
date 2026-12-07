import { describe, expect, it } from "vitest";
import { decisionBucket, defaultScopeManifest, isMorePermissive } from "./governance";

describe("governance helpers", () => {
  it("treats only a move towards allow as more permissive", () => {
    expect(isMorePermissive("deny", "ask")).toBe(true);
    expect(isMorePermissive("ask", "allow")).toBe(true);
    expect(isMorePermissive("deny", "allow")).toBe(true);
    expect(isMorePermissive("allow", "ask")).toBe(false);
    expect(isMorePermissive("ask", "ask")).toBe(false);
  });

  it("buckets decision kinds for the audit filter, leaving an undone approval unbucketed", () => {
    expect(decisionBucket("auto-approved")).toBe("allowed");
    expect(decisionBucket("user-approved")).toBe("allowed");
    expect(decisionBucket("review-would-approve")).toBe("allowed");
    expect(decisionBucket("auto-denied")).toBe("denied");
    expect(decisionBucket("user-denied")).toBe("denied");
    expect(decisionBucket("card-shown")).toBe("asked");
    expect(decisionBucket("user-undone")).toBeUndefined();
  });

  it("starts a bot with no manifest asking first, except reads and network", () => {
    const manifest = defaultScopeManifest("b1");
    expect(manifest.classes.read).toBe("allow");
    expect(manifest.classes.network).toBe("allow");
    expect(manifest.classes.shell).toBe("ask");
    expect(manifest.classes.send).toBe("ask");
    expect(manifest.tools?.fill_login).toBe("deny");
    expect(manifest.version).toBe(1);
  });

  it("allows the first-party coordination and proposal tools by default, like the server", () => {
    const manifest = defaultScopeManifest("b1");
    for (const tool of [
      "coordinate_bots",
      "propose_profile",
      "propose_team_setup",
      "propose_bot_deletion",
      "create_bot",
      "skill_manage",
      "trigger",
      "delete_trigger",
    ]) {
      expect(manifest.tools?.[tool], tool).toBe("allow");
    }
  });
});
