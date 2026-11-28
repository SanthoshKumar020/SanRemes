import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("ffmpeg skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "ffmpeg", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "ffmpeg"),
    );
    expect(manifest.id).toBe("ffmpeg");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("ffmpeg");
  });

  it("is discovered as a bundled skill and triggers on an ffmpeg request", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "ffmpeg");
    expect(found?.instructions).toContain("---\nname: ffmpeg");
    expect(found?.instructions).toContain("ffmpeg-ops.ts");
    expect(found?.instructions).toContain("FFmpeg Skill");
  });
});
