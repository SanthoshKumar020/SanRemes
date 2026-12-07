import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../../server/skill-library.ts";

describe("video-catalog skill", () => {
  it("has a valid manifest whose id matches its folder", () => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", "video-catalog", "manifest.json"), "utf8")),
      join(process.cwd(), "skills", "video-catalog"),
    );
    expect(manifest.id).toBe("video-catalog");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms).toContain("video catalog");
  });

  it("is discovered as a bundled skill and points at the catalog", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "video-catalog");
    expect(found?.instructions).toContain("---\nname: video-catalog");
    expect(found?.instructions).toContain("catalog.md");
    expect(found?.instructions).toContain("undeclared");
  });

  it("ships a catalog listing the video repos with URLs and license status", () => {
    const catalogPath = join(process.cwd(), "skills", "video-catalog", "catalog.md");
    expect(existsSync(catalogPath)).toBe(true);
    const catalog = readFileSync(catalogPath, "utf8");
    for (const repo of [
      "github.com/yt-dlp/yt-dlp",
      "github.com/heygen-com/hyperframes",
      "github.com/AgriciDaniel/claude-shorts",
      "github.com/kajisho5/ffmpeg-skill",
      "github.com/iart-ai/motion-skills",
      "github.com/CloudAI-X/threejs-skills",
      "github.com/kurbaitaev/ghost-editor",
      "github.com/mrpaidsocial/mrpaidsocial-video-editor-agent",
      "github.com/zhuyansen/awesome-claude-video-skills",
    ]) {
      expect(catalog).toContain(repo);
    }
    expect(catalog).toContain("Unlicense");
    expect(catalog).toContain("Apache-2.0");
    expect(catalog).toContain("Undeclared");
  });
});
