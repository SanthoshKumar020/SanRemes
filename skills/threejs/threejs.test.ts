import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("threejs skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "threejs", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "threejs"),
    );
    expect(manifest.id).toBe("threejs");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("three.js");
  });

  it("is discovered as a bundled skill and triggers on a three.js request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "threejs");
    expect(found?.instructions).toContain("---\nname: threejs");
    expect(found?.instructions).toContain("r186");
    expect(found?.instructions).toContain("Three.js Skills");
  });
});
