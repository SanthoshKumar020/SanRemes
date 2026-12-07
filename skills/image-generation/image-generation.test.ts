import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("image-generation skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "image-generation", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "image-generation"),
    );
    expect(manifest.id).toBe("image-generation");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("generate an image");
  });

  it("is discovered as a bundled skill and triggers on an image request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "image-generation");
    expect(found?.instructions).toContain("---\nname: image-generation");
    expect(found?.instructions).toContain("stable-diffusion.cpp");
    expect(found?.instructions).toContain("FastSD CPU");
    expect(found?.instructions).toContain("Never download a model without");
  });
});
