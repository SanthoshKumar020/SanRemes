import { describe, expect, it } from "vitest";

import { effectiveSwitchSelection } from "./model-switch.ts";

describe("effectiveSwitchSelection", () => {
  it("keeps the model and an offered effort, and drops the variant", () => {
    expect(effectiveSwitchSelection(
      { instanceId: "copilot", model: "gpt-5.4", effort: "high", variant: "reasoning-x" },
      ["low", "high"],
    )).toEqual({ selection: { instanceId: "copilot", model: "gpt-5.4", effort: "high" }, effortDropped: false });
  });

  it("drops an effort the new model does not offer", () => {
    expect(effectiveSwitchSelection(
      { instanceId: "copilot", model: "gpt-5.4-mini", effort: "high" },
      ["low"],
    )).toEqual({ selection: { instanceId: "copilot", model: "gpt-5.4-mini" }, effortDropped: true });
  });

  it("keeps the effort when the new model's levels are unknown (queued switch)", () => {
    expect(effectiveSwitchSelection(
      { instanceId: "ollama", model: "qwen3:8b", effort: "low" },
      undefined,
    )).toEqual({ selection: { instanceId: "ollama", model: "qwen3:8b", effort: "low" }, effortDropped: false });
  });

  it("passes a selection with no effort through unchanged", () => {
    expect(effectiveSwitchSelection({ instanceId: "copilot", model: "gpt-5.4" }, ["low", "high"]))
      .toEqual({ selection: { instanceId: "copilot", model: "gpt-5.4" }, effortDropped: false });
  });
});
