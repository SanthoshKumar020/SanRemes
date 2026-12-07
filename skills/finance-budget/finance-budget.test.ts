import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

const DIR = join(process.cwd(), "skills", "finance-budget");

describe("finance-budget skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")), DIR);
    expect(manifest.id).toBe("finance-budget");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("budget");
  });

  it("is discovered as a bundled skill with the right frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "finance-budget");
    expect(found?.instructions).toContain("---\nname: finance-budget");
  });

  it("is India-adapted, disclaimed, and never executes money movement", () => {
    const instructions = readFileSync(join(DIR, "SKILL.md"), "utf8");
    expect(instructions).toContain("rupees");
    expect(instructions).toContain("Zakat");
    expect(instructions).toContain("not financial advice");
    expect(instructions).toContain("never executes");
    expect(instructions).not.toContain("execute a trade");
  });
});
