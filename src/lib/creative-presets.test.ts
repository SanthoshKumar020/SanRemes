import { describe, expect, it } from "vitest";

import { applyCreativePreset, CREATIVE_PRESETS } from "./creative-presets";

describe("creative presets", () => {
  it("covers social, pitch, short video and report, each with a format and a starting prompt", () => {
    expect(CREATIVE_PRESETS.map((preset) => preset.id)).toEqual(["social", "pitch", "short-video", "report"]);
    for (const preset of CREATIVE_PRESETS) {
      const applied = applyCreativePreset(preset);
      expect(applied.kind).toBe(preset.kind);
      expect(applied.prompt.length).toBeGreaterThan(0);
      expect(applied.title).toBe(preset.title ?? "");
    }
  });

  it("resolves the pitch preset to the slides template and the report preset to the document template", () => {
    const pitch = CREATIVE_PRESETS.find((preset) => preset.id === "pitch")!;
    expect(applyCreativePreset(pitch).template?.id).toBe("slides");
    const report = CREATIVE_PRESETS.find((preset) => preset.id === "report")!;
    expect(applyCreativePreset(report).template?.id).toBe("doc");
  });

  it("leaves the social and short-video presets template-free", () => {
    for (const id of ["social", "short-video"] as const) {
      const preset = CREATIVE_PRESETS.find((candidate) => candidate.id === id)!;
      expect(applyCreativePreset(preset).template).toBeNull();
    }
  });
});
