import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills } from "../skill-library.ts";
import { PREBUILT_SYSTEMS } from "../systems/prebuilt.ts";

const FINANCE_SKILL_IDS = [
  "finance-budget",
  "finance-debt",
  "finance-emergency",
  "finance-networth",
  "finance-retirement",
  "finance-portfolio",
  "finance-fire",
  "finance-taxes",
];

describe("Personal Finance System wiring", () => {
  it("discovers all eight finance skills in the library", () => {
    const ids = loadBundledSkills(join(process.cwd(), "skills")).map((skill) => skill.manifest.id);
    for (const id of FINANCE_SKILL_IDS) expect(ids).toContain(id);
  });

  it("ships a Personal Finance system naming the eight skills, budget and debt first", () => {
    const system = PREBUILT_SYSTEMS.find((candidate) => candidate.id === "system-personal-finance");
    expect(system).toBeDefined();
    expect(system?.name).toBe("Personal Finance");
    const named = FINANCE_SKILL_IDS.filter((id) => system?.instructions.includes(id));
    expect(named).toEqual(FINANCE_SKILL_IDS);
    expect(system?.instructions.indexOf("finance-budget")).toBeLessThan(system?.instructions.indexOf("finance-emergency") ?? -1);
    expect(system?.instructions).toContain("not financial advice");
    expect(system?.instructions).toContain("never taken to repay an existing debt");
  });
});
