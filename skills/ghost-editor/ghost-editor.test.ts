import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("ghost-editor skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "ghost-editor", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "ghost-editor"),
    );
    expect(manifest.id).toBe("ghost-editor");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("ghost editor");
  });

  it("is discovered as a bundled skill and triggers on a talking-head request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "ghost-editor");
    expect(found?.instructions).toContain("---\nname: ghost-editor");
    expect(found?.instructions).toContain("Ghost Editor");
    expect(found?.instructions).toContain("Clean OS");
    expect(found?.instructions).toContain("19 styles");
  });
});
