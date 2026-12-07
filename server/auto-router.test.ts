import { describe, expect, it, vi } from "vitest";

import type { Decider } from "./decider/index.ts";
import { autoRouteTurn, createTurnClassifier, type AutoRouteInput } from "./auto-router.ts";
import type { ModelCatalog } from "./contracts.ts";

const GB = 1024 ** 3;
const catalog: ModelCatalog = {
  default: "claude-opus-5",
  options: [
    { id: "claude-opus-5", label: "Opus", contextWindow: 200_000 },
    { id: "claude-haiku-4-5", label: "Claude Haiku 4.5", contextWindow: 200_000 },
    { id: "free/model:free", label: "Free", contextWindow: 128_000 },
    { id: "tiny/model:free", label: "Tiny", contextWindow: 8_000 },
    { id: "qwen3:4b", label: "Qwen 4B", contextWindow: 32_768 },
  ],
};
const roomy = { freeBytes: 3 * GB, totalBytes: 8 * GB };
const short = { freeBytes: 1 * GB, totalBytes: 8 * GB };

const base = (overrides: Partial<AutoRouteInput> = {}): AutoRouteInput => ({
  signals: { text: "hey", attachments: 0, priorTurnUsedTools: false },
  deterministicTier: "simple",
  fastModel: "claude-haiku-4-5",
  model: "claude-opus-5",
  effort: "high",
  variant: "v",
  catalog,
  auto: {},
  ...overrides,
});

function stubDecider(choose: Decider["choose"]): Decider {
  return {
    ask: () => { throw new Error("unused"); },
    choose,
    score: () => { throw new Error("unused"); },
    yesNo: () => { throw new Error("unused"); },
    testKey: () => { throw new Error("unused"); },
  } as unknown as Decider;
}

describe("createTurnClassifier", () => {
  it("takes a sure decider answer", async () => {
    const choose = vi.fn(async (_seam: unknown, _state: { text: string }) => ({ ok: true as const, provider: "jev" as const, answers: { type: "choice" as const, choice: "complex" as const, pTop: 0.9, margin: 0.8, probabilities: {} }, latencyMs: 10 }));
    const classify = createTurnClassifier(stubDecider(choose as unknown as Decider["choose"]));
    await expect(classify("fix the failing test")).resolves.toBe("complex");
    const state = choose.mock.calls[0]![1];
    expect(state.text).toBe("fix the failing test");
  });

  it("clips the state to 2000 characters", async () => {
    const choose = vi.fn(async (_seam: unknown, _state: { text: string }) => ({ ok: true as const, provider: "jev" as const, answers: { type: "choice" as const, choice: "simple" as const, pTop: 0.9, margin: 0.8, probabilities: {} }, latencyMs: 10 }));
    const classify = createTurnClassifier(stubDecider(choose as unknown as Decider["choose"]));
    await classify("x".repeat(5000));
    expect(choose.mock.calls[0]![1].text).toHaveLength(2000);
  });

  it("falls back on an unsure answer", async () => {
    const choose = vi.fn(async (_seam: unknown, _state: { text: string }) => ({ ok: true as const, provider: "jev" as const, answers: { type: "choice" as const, choice: "simple" as const, pTop: 0.5, margin: 0.1, probabilities: {} }, latencyMs: 10 }));
    await expect(createTurnClassifier(stubDecider(choose as unknown as Decider["choose"]))("hey")).resolves.toBeNull();
  });

  it("falls back when the decider fails", async () => {
    const choose = vi.fn(async () => ({ ok: false as const, reason: "timeout" as const }));
    await expect(createTurnClassifier(stubDecider(choose as unknown as Decider["choose"]))("hey")).resolves.toBeNull();
  });

  it("never calls the decider for an empty message", async () => {
    const choose = vi.fn(async () => ({ ok: false as const, reason: "timeout" as const }));
    await expect(createTurnClassifier(stubDecider(choose as unknown as Decider["choose"]))("   ")).resolves.toBeNull();
    expect(choose).not.toHaveBeenCalled();
  });
});

describe("autoRouteTurn", () => {
  it("plan mode keeps the configured model and reports plan", async () => {
    const result = await autoRouteTurn(base({ auto: { planMode: true } }));
    expect(result.model).toBe("claude-opus-5");
    expect(result.mode).toBe("plan");
    expect(result.effort).toBe("high");
    expect(result.route.tierSource).toBe("plan");
  });

  it("a simple turn takes the fast sibling", async () => {
    const result = await autoRouteTurn(base());
    expect(result).toMatchObject({ tier: "simple", model: "claude-haiku-4-5", quickModel: "Claude Haiku 4.5" });
    expect(result.effort).toBeUndefined();
    expect(result.route.tierSource).toBe("deterministic");
  });

  it("a refused fast sibling falls through to the free list", async () => {
    const result = await autoRouteTurn(base({ refused: new Set(["claude-haiku-4-5"]), auto: { freeModels: ["free/model:free"] } }));
    expect(result.model).toBe("free/model:free");
    expect(result.route.tried).toEqual(["claude-haiku-4-5", "free/model:free"]);
  });

  it("a free model that no longer fits the conversation is skipped", async () => {
    const result = await autoRouteTurn(base({
      refused: new Set(["claude-haiku-4-5"]),
      contextTokens: 100_000,
      auto: { freeModels: ["tiny/model:free", "free/model:free"] },
    }));
    expect(result.model).toBe("free/model:free");
  });

  it("the local model runs only when memory is spare", async () => {
    const allowed = await autoRouteTurn(base({
      refused: new Set(["claude-haiku-4-5"]),
      auto: { localModel: "qwen3:4b", memory: roomy },
    }));
    expect(allowed.model).toBe("qwen3:4b");
    const denied = await autoRouteTurn(base({
      refused: new Set(["claude-haiku-4-5"]),
      auto: { localModel: "qwen3:4b", memory: short },
    }));
    expect(denied.model).toBe("claude-opus-5");
    expect(denied.route.reasons.join(" ")).toContain("memory is short");
  });

  it("a simple turn with nothing else to run on keeps the configured model", async () => {
    const result = await autoRouteTurn(base({ fastModel: undefined, auto: {} }));
    expect(result.model).toBe("claude-opus-5");
    expect(result.effort).toBe("high");
  });

  it("a complex turn keeps the configured model", async () => {
    const result = await autoRouteTurn(base({ deterministicTier: "complex" }));
    expect(result).toMatchObject({ tier: "complex", model: "claude-opus-5", effort: "high", variant: "v" });
  });

  it("a refused complex model walks the fallback chain in order", async () => {
    const result = await autoRouteTurn(base({
      deterministicTier: "complex",
      refused: new Set(["claude-opus-5", "fallback-one"]),
      auto: { fallbacks: [{ instanceId: "a", model: "fallback-one" }, { instanceId: "b", model: "free/model:free" }] },
    }));
    expect(result.model).toBe("free/model:free");
    expect(result.route.tried).toEqual(["claude-opus-5", "free/model:free"]);
  });

  it("with no fallback fitting, the configured model runs", async () => {
    const result = await autoRouteTurn(base({
      deterministicTier: "complex",
      refused: new Set(["claude-opus-5"]),
      auto: { fallbacks: [] },
    }));
    expect(result.model).toBe("claude-opus-5");
  });

  it("the decider tier wins over the deterministic tier", async () => {
    const classify = async () => "complex" as const;
    const result = await autoRouteTurn(base({ auto: { classify } }));
    expect(result.tier).toBe("complex");
    expect(result.route.tierSource).toBe("decider");
  });

  it("a failing classifier falls back to the deterministic tier", async () => {
    const classify = async (): Promise<null> => { throw new Error("decider down"); };
    const result = await autoRouteTurn(base({ auto: { classify: classify as never } }));
    expect(result.tier).toBe("simple");
    expect(result.route.tierSource).toBe("deterministic");
  });
});
