import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

const DIR = join(process.cwd(), "skills", "finance-taxes");

describe("finance-taxes skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")), DIR);
    expect(manifest.id).toBe("finance-taxes");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("income tax");
  });

  it("is discovered as a bundled skill with the right frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "finance-taxes");
    expect(found?.instructions).toContain("---\nname: finance-taxes");
  });

  it("states the FY 2026-27 new-regime slabs and the verify-at-filing note", () => {
    const instructions = readFileSync(join(DIR, "SKILL.md"), "utf8");
    expect(instructions).toContain("FY 2026-27");
    expect(instructions).toContain("Rs 4 lakh");
    expect(instructions).toContain("30% above Rs 24 lakh");
    expect(instructions).toContain("verify them at filing time");
    expect(instructions).toContain("Zakat is separate from tax");
    expect(instructions).toContain("not financial advice");
    expect(instructions).toContain("never executes");
  });
});
