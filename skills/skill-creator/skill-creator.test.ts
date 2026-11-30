import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { validateInstalledSkills } from "../../shared/skill-validate.ts";
import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("skill-creator skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "skill-creator", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "skill-creator"),
    );
    expect(manifest.id).toBe("skill-creator");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("make a skill");
  });

  it("is discovered as a bundled skill and triggers on a skill request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "skill-creator");
    expect(found?.instructions).toContain("---\nname: skill-creator");
    expect(found?.instructions).toContain("validateSkillMd");
  });

  it("passes the validator together with the installed document skills", () => {
    const names = ["pdf", "word", "excel", "powerpoint", "skill-creator"];
    const skills = names.map((name) => ({
      name,
      raw: readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8"),
    }));
    expect(validateInstalledSkills(skills)).toEqual([]);
  });
});
