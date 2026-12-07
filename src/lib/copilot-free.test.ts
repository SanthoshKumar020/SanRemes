import { describe, expect, it } from "vitest";

import type { InstanceInfo } from "@/state/store";
import { copilotFreeSelection } from "./copilot-free";

const instance = (over: Partial<InstanceInfo> = {}): InstanceInfo => ({
  instanceId: "githubCopilot", driverKind: "copilotAgent", displayName: "Copilot",
  snapshot: { state: "available", authenticated: true },
  models: { default: "gpt-5", options: [{ id: "gpt-5", label: "GPT-5" }, { id: "gpt-5-mini", label: "GPT-5 mini" }] },
  ...over,
} as unknown as InstanceInfo);

describe("copilotFreeSelection", () => {
  it("picks the default model when Copilot Free is available", () => {
    expect(copilotFreeSelection([instance()])).toEqual({ instanceId: "githubCopilot", model: "gpt-5" });
  });

  it("falls back to the first offered model when the default is no longer offered", () => {
    const offered = instance({ models: { default: "gone", options: [{ id: "gpt-5-mini", label: "GPT-5 mini" }] } });
    expect(copilotFreeSelection([offered])).toEqual({ instanceId: "githubCopilot", model: "gpt-5-mini" });
  });

  it("returns null when Copilot Free is unavailable, blocked, or offers no model", () => {
    expect(copilotFreeSelection([])).toBeNull();
    expect(copilotFreeSelection([instance({ snapshot: { state: "unavailable" } })])).toBeNull();
    expect(copilotFreeSelection([instance({ policy: { organizationName: "Acme", reason: "blocked" } })])).toBeNull();
    expect(copilotFreeSelection([instance({ models: { default: "", options: [] } })])).toBeNull();
  });
});
