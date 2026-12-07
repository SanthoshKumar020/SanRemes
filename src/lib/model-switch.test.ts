import { describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  api: vi.fn(async (..._args: unknown[]) => ({ applied: "live", selection: { instanceId: "claude", model: "claude-opus-5" }, effortDropped: false })),
}));
vi.mock("@/state/store", () => ({ api: (...args: unknown[]) => fixture.api(...args) }));

const { switchThreadModel } = await import("./model-switch");

describe("switchThreadModel", () => {
  it("posts the selection to the switch endpoint", async () => {
    const result = await switchThreadModel("bot-1", "thread-1", { instanceId: "claude", model: "claude-opus-5" });
    expect(result).toEqual({ applied: "live", selection: { instanceId: "claude", model: "claude-opus-5" }, effortDropped: false });
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/bot-1/tasks/thread-1/switch-model", {
      method: "POST",
      body: JSON.stringify({ modelSelection: { instanceId: "claude", model: "claude-opus-5" } }),
    });
  });
});
