import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createSkillLayers } from "./skill-layers.ts";

function layers() {
  const sources = new Map<string, string>([
    ["penguin", "# Penguin\nConvert times between timezones."],
    ["joust", "# Joust\nHelpers race. Only the best is kept."],
  ]);
  const control = createSkillLayers({
    listSources: () => [...sources.keys()].sort(),
    readSource: (name) => sources.get(name) ?? null,
    dataDir: mkdtempSync(join(tmpdir(), "skill-layers-")),
    now: () => 1700000000000,
  });
  return { control, sources };
}

describe("skill-layers", () => {
  it("creates a derivative from a source snapshot and never touches the source", () => {
    const { control, sources } = layers();
    const created = control.createDerivative("penguin", "# Penguin, mine\nConvert times, my way.");
    expect("derivative" in created).toBe(true);
    if (!("derivative" in created)) return;
    expect(created.derivative.sourceSnapshot).toBe("# Penguin\nConvert times between timezones.");
    expect(sources.get("penguin")).toBe("# Penguin\nConvert times between timezones.");
    const updated = control.updateDerivative("penguin", "# Penguin, mine v2\nConvert times, my way.");
    expect("derivative" in updated && updated.derivative.derivative).toContain("v2");
    expect(control.getDerivative("penguin")?.derivative).toContain("v2");
  });

  it("refuses a derivative of an unknown source, an empty one, or a duplicate", () => {
    const { control } = layers();
    expect(control.createDerivative("nope", "text")).toEqual({ error: expect.stringContaining("do not know a source skill") });
    expect(control.createDerivative("penguin", "  ")).toEqual({ error: expect.stringContaining("needs content") });
    expect(control.createDerivative("../escape", "text")).toEqual({ error: expect.stringContaining("Bad skill name") });
    control.createDerivative("penguin", "mine");
    expect(control.createDerivative("penguin", "again")).toEqual({ error: expect.stringContaining("already exists") });
  });

  it("detects a source update and shows the three-way view", () => {
    const { control, sources } = layers();
    control.createDerivative("joust", "# Joust, mine\nHelpers race, my scoring.");
    expect(control.checkUpdates()).toEqual([
      { name: "joust", changed: false },
    ]);
    sources.set("joust", "# Joust\nHelpers race. Only the best is kept. New rule: ties go to the faster helper.");
    expect(control.checkUpdates()).toEqual([{ name: "joust", changed: true }]);
    const view = control.threeWay("joust");
    expect("threeWay" in view).toBe(true);
    if (!("threeWay" in view)) return;
    expect(view.threeWay.sourceOld).toBe("# Joust\nHelpers race. Only the best is kept.");
    expect(view.threeWay.sourceNew).toContain("ties go to the faster helper");
    expect(view.threeWay.derivative).toContain("my scoring");
  });

  it("accept keeps the derivative and moves the snapshot; keep changes nothing", () => {
    const { control, sources } = layers();
    control.createDerivative("joust", "# Joust, mine\nHelpers race, my scoring.");
    sources.set("joust", "# Joust\nHelpers race. New rule.");
    const kept = control.resolve("joust", "keep");
    expect("derivative" in kept && kept.derivative.sourceSnapshot).toBe("# Joust\nHelpers race. Only the best is kept.");
    const accepted = control.resolve("joust", "accept");
    expect("derivative" in accepted).toBe(true);
    if (!("derivative" in accepted)) return;
    expect(accepted.derivative.sourceSnapshot).toBe("# Joust\nHelpers race. New rule.");
    expect(accepted.derivative.derivative).toContain("my scoring");
    expect(control.checkUpdates()).toEqual([{ name: "joust", changed: false }]);
  });

  it("merge needs caller-supplied text and never computes one itself", () => {
    const { control, sources } = layers();
    control.createDerivative("joust", "# Joust, mine\nHelpers race, my scoring.");
    sources.set("joust", "# Joust\nHelpers race. New rule.");
    const noText = control.resolve("joust", "merge");
    expect("error" in noText && noText.error).toContain("never computed here");
    const merged = control.resolve("joust", "merge", "# Joust, merged\nHelpers race, my scoring, plus the new rule.");
    expect("derivative" in merged).toBe(true);
    if (!("derivative" in merged)) return;
    expect(merged.derivative.derivative).toContain("merged");
    expect(merged.derivative.sourceSnapshot).toContain("New rule");
  });

  it("refuses three-way and resolve without a derivative, and reports a deleted source", () => {
    const { control, sources } = layers();
    expect(control.threeWay("penguin")).toEqual({ error: expect.stringContaining("No derivative") });
    expect(control.resolve("penguin", "accept")).toEqual({ error: expect.stringContaining("No derivative") });
    control.createDerivative("penguin", "mine");
    sources.delete("penguin");
    expect(control.checkUpdates()).toEqual([{ name: "penguin", changed: false }]);
    const view = control.threeWay("penguin");
    expect("threeWay" in view && view.threeWay.sourceNew).toBeNull();
    expect(control.resolve("penguin", "accept")).toEqual({ error: expect.stringContaining("is gone") });
  });

  it("removes a derivative and lists the rest", () => {
    const { control } = layers();
    control.createDerivative("penguin", "mine");
    control.createDerivative("joust", "mine");
    expect(control.listDerivatives().map((record) => record.name)).toEqual(["joust", "penguin"]);
    expect(control.removeDerivative("penguin")).toBe(true);
    expect(control.removeDerivative("penguin")).toBe(false);
    expect(control.listDerivatives().map((record) => record.name)).toEqual(["joust"]);
  });
});
