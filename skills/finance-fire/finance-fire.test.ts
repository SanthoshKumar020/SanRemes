import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

const DIR = join(process.cwd(), "skills", "finance-fire");

describe("finance-fire skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")), DIR);
    expect(manifest.id).toBe("finance-fire");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("FIRE");
  });

  it("is discovered as a bundled skill with the right frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "finance-fire");
    expect(found?.instructions).toContain("---\nname: finance-fire");
  });

  it("is India-adapted, disclaimed, and never executes money movement", () => {
    const instructions = readFileSync(join(DIR, "SKILL.md"), "utf8");
    expect(instructions).toContain("rupees");
    expect(instructions).toContain("25 times yearly expenses");
    expect(instructions).toContain("not financial advice");
    expect(instructions).toContain("never executes");
  });
});
