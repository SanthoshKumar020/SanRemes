import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("motion-graphics skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "motion-graphics", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "motion-graphics"),
    );
    expect(manifest.id).toBe("motion-graphics");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("motion graphics");
  });

  it("is discovered as a bundled skill and triggers on a motion-graphics request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "motion-graphics");
    expect(found?.instructions).toContain("---\nname: motion-graphics");
    expect(found?.instructions).toContain("Motion Skills");
    expect(found?.instructions).toContain("kinetic-typography-skills");
  });
});
