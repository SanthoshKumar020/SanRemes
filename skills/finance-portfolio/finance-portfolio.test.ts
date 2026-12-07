import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

const DIR = join(process.cwd(), "skills", "finance-portfolio");

describe("finance-portfolio skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")), DIR);
    expect(manifest.id).toBe("finance-portfolio");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("portfolio");
  });

  it("is discovered as a bundled skill with the right frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "finance-portfolio");
    expect(found?.instructions).toContain("---\nname: finance-portfolio");
  });

  it("screens compliance first, names the halal screens, and never trades", () => {
    const instructions = readFileSync(join(DIR, "SKILL.md"), "utf8");
    expect(instructions).toContain("33%");
    expect(instructions).toContain("5%");
    expect(instructions).toContain("sukuk availability in India is limited");
    expect(instructions).toContain("not financial advice");
    expect(instructions).toContain("never executes trades");
  });
});
