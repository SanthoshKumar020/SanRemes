import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("reel-style skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "reel-style", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "reel-style"),
    );
    expect(manifest.id).toBe("reel-style");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("edit like this reel");
  });

  it("is discovered as a bundled skill and describes the style-clone pipeline in its own words", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "reel-style");
    expect(found?.instructions).toContain("---\nname: reel-style");
    expect(found?.instructions).toContain("style guide");
    expect(found?.instructions).toContain("original SanRemes work");
    expect(found?.instructions).toContain("no license");
  });
});
