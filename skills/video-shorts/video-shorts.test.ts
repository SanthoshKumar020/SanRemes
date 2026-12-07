import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("video-shorts skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "video-shorts", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "video-shorts"),
    );
    expect(manifest.id).toBe("video-shorts");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("shorts");
  });

  it("is discovered as a bundled skill and triggers on a shorts request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "video-shorts");
    expect(found?.instructions).toContain("---\nname: video-shorts");
    expect(found?.instructions).toContain("sentence ends");
    expect(found?.instructions).toContain("Claude Shorts");
  });
});
