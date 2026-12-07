import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createModelSync, type ModelSyncBot } from "./model-sync.ts";
import { FREE_MODEL_PREFERENCE } from "./drivers/openrouter-free.ts";

const CATALOG = ["model-a", "model-b", "model-c", "model-d", ...FREE_MODEL_PREFERENCE];

function bots(): ModelSyncBot[] {
  return [
    { id: "bot-1", name: "Chief", model: "model-a" },
    { id: "bot-2", name: "Scout", model: "model-a" },
  ];
}

function sync(overrides: Partial<Parameters<typeof createModelSync>[0]> = {}) {
  const applied: Array<{ botId: string; model: string }> = [];
  const control = createModelSync({
    listBots: bots,
    catalog: CATALOG,
    setModel: (botId, model) => {
      applied.push({ botId, model });
      return true;
    },
    dataDir: mkdtempSync(join(tmpdir(), "model-sync-")),
    now: () => 1700000000000,
    ...overrides,
  });
  return { control, applied };
}

describe("model-sync", () => {
  it("ships built-in presets from the existing free-model chain only", () => {
    const { control } = sync();
    const presets = control.presets();
    expect(presets.map((preset) => preset.id)).toContain("free");
    expect(presets.map((preset) => preset.id)).toContain("free-light");
    for (const preset of presets) {
      expect(preset.roles.main.provider).toBe("openrouter");
    }
    expect(control.activePreset()?.id).toBe("free");
  });

  it("applies one preset across the fleet: each bot gets its assigned role's model", () => {
    const { control, applied } = sync();
    const assigned = control.assign("bot-2", "sub-agent");
    expect(assigned).toEqual({ role: "sub-agent" });
    const result = control.applyPreset("free", "test");
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.applications).toHaveLength(2);
    expect(result.applications.find((entry) => entry.botId === "bot-1")?.role).toBe("main");
    expect(result.applications.find((entry) => entry.botId === "bot-2")?.role).toBe("sub-agent");
    expect(result.applications.every((entry) => entry.status === "applied")).toBe(true);
    expect(applied).toHaveLength(2);
    expect(control.activePreset()?.id).toBe("free");
  });

  it("records as pending when no bot store is wired, and applies later", () => {
    const { control } = sync({ setModel: () => false });
    const result = control.applyPreset("free", "test");
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.applications.every((entry) => entry.status === "pending")).toBe(true);
    expect(result.applications[0]?.reason).toBe("no bot store wired");
    const pending = result.applications[0]!;
    expect(control.applyApplication(pending.id)).toEqual(pending);
  });

  it("refuses a preset with an unknown provider or a model outside the catalog", () => {
    const { control } = sync();
    const badProvider = control.createPreset("Bad", {
      main: { provider: "no-such-provider", model: "model-a" },
      auxiliary: { provider: "openrouter", model: "model-b" },
      "sub-agent": { provider: "openrouter", model: "model-c" },
    });
    expect("error" in badProvider && badProvider.error).toContain("Unknown provider");
    const badModel = control.createPreset("Bad model", {
      main: { provider: "openrouter", model: "model-z" },
      auxiliary: { provider: "openrouter", model: "model-b" },
      "sub-agent": { provider: "openrouter", model: "model-c" },
    });
    expect("error" in badModel && badModel.error).toContain("Unknown model");
  });

  it("stores a valid custom preset and refuses a duplicate name", () => {
    const { control } = sync();
    const created = control.createPreset("Team", {
      main: { provider: "openrouter", model: "model-a" },
      auxiliary: { provider: "openrouter", model: "model-b" },
      "sub-agent": { provider: "openrouter", model: "model-c" },
    });
    expect("preset" in created && created.preset.id).toBe("team");
    const duplicate = control.createPreset("Team", {
      main: { provider: "openrouter", model: "model-a" },
      auxiliary: { provider: "openrouter", model: "model-b" },
      "sub-agent": { provider: "openrouter", model: "model-c" },
    });
    expect("error" in duplicate && duplicate.error).toContain("already exists");
    expect(control.setActive("team")?.id).toBe("team");
    expect(control.setActive("no-such-preset")).toBeNull();
  });

  it("refuses to assign an unknown bot or an unknown role", () => {
    const { control } = sync();
    expect(control.assign("bot-9", "main")).toEqual({ error: expect.stringContaining("do not know a bot") });
    expect(control.assign("bot-1", "nope" as never)).toEqual({ error: expect.stringContaining("Unknown role") });
  });

  it("refuses an unknown preset on apply", () => {
    const { control } = sync();
    const result = control.applyPreset("no-such-preset", "test");
    expect("error" in result && result.error).toContain("do not know a preset");
  });
});
