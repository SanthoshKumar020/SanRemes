import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

const DIR = join(process.cwd(), "skills", "finance-debt");

describe("finance-debt skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8")), DIR);
    expect(manifest.id).toBe("finance-debt");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("debt");
  });

  it("is discovered as a bundled skill with the right frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "finance-debt");
    expect(found?.instructions).toContain("---\nname: finance-debt");
  });

  it("states the hard rule: never take a new loan to repay an existing debt", () => {
    const instructions = readFileSync(join(DIR, "SKILL.md"), "utf8");
    expect(instructions.toLowerCase()).toContain("never take a new loan to repay an existing debt");
    expect(instructions).toContain("Avalanche");
    expect(instructions).toContain("Snowball");
    expect(instructions).toContain("not financial advice");
    expect(instructions).toContain("never executes");
  });
});
