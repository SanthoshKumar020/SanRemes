import { describe, expect, it, vi } from "vitest";

import { switchLiveAcpModel } from "./session-model-controls.ts";
import type { AcpSession } from "./turn-state.ts";

type StubSession = NonNullable<Parameters<typeof switchLiveAcpModel>[0]>;

function stubSession(overrides: Partial<StubSession> & { request: StubSession["acp"]["request"] }): StubSession {
  const { request, ...rest } = overrides;
  return {
    acp: { request } as AcpSession["acp"],
    closing: false,
    current: {} as AcpSession["current"],
    dead: false,
    sessionConfigResult: { configOptions: [{ id: "model", type: "select", currentValue: "model-a", options: [{ value: "model-a" }, { value: "model-b" }] }] },
    sessionId: "session-1",
    ...rest,
  };
}

describe("switchLiveAcpModel", () => {
  it("switches via set_config_option and confirms the new model", async () => {
    const request = vi.fn(async (_method: string, _params: unknown, _timeout?: number, receive?: (result: unknown) => void) => {
      const result = { configOptions: [{ id: "model", type: "select", currentValue: "model-b", options: [{ value: "model-a" }, { value: "model-b" }] }] };
      receive?.(result);
      return result;
    });
    const session = stubSession({ request });
    await expect(switchLiveAcpModel(session, { configId: "model" }, "Test", "model-b", 1000)).resolves.toBe("switched");
    expect(request).toHaveBeenCalledWith("session/set_config_option", { sessionId: "session-1", configId: "model", value: "model-b" }, 1000, expect.any(Function));
    expect(session.sessionConfigResult.configOptions[0].currentValue).toBe("model-b");
  });

  it("switches via legacy set_model when the agent lists models without a config option", async () => {
    const request = vi.fn(async (_method: string, _params: unknown, _timeout?: number, receive?: (result: unknown) => void) => {
      const result = { models: { availableModels: [{ modelId: "model-a" }, { modelId: "model-b" }], currentModelId: "model-b" } };
      receive?.(result);
      return result;
    });
    const session = stubSession({
      request,
      sessionConfigResult: { models: { availableModels: [{ modelId: "model-a" }, { modelId: "model-b" }], currentModelId: "model-a" } },
    });
    await expect(switchLiveAcpModel(session, { configId: "model", allowLegacy: true }, "Test", "model-b", 1000)).resolves.toBe("switched");
    expect(request).toHaveBeenCalledWith("session/set_model", { sessionId: "session-1", modelId: "model-b" }, 1000, expect.any(Function));
  });

  it("refuses when no turn is running on the session", async () => {
    const request = vi.fn(async () => ({}));
    const session = stubSession({ request, current: null });
    await expect(switchLiveAcpModel(session, { configId: "model" }, "Test", "model-b", 1000)).resolves.toBe("refused");
    expect(request).not.toHaveBeenCalled();
  });

  it("refuses when the agent rejects the switch", async () => {
    const request = vi.fn(async () => { throw new Error("Method not found"); });
    const session = stubSession({ request });
    await expect(switchLiveAcpModel(session, { configId: "model" }, "Test", "model-b", 1000)).resolves.toBe("refused");
  });

  it("refuses when the agent answers but keeps the old model", async () => {
    const request = vi.fn(async (_method: string, _params: unknown, _timeout?: number, receive?: (result: unknown) => void) => {
      const result = { configOptions: [{ id: "model", type: "select", currentValue: "model-a", options: [{ value: "model-a" }, { value: "model-b" }] }] };
      receive?.(result);
      return result;
    });
    const session = stubSession({ request });
    await expect(switchLiveAcpModel(session, { configId: "model" }, "Test", "model-b", 1000)).resolves.toBe("refused");
  });
});
