import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../server/skill-library.ts";

const GAME_DEV_SKILLS = [
  "game-start-session",
  "game-end-session",
  "game-new-feature",
  "game-bug-hunt",
  "game-stuck",
  "game-playtest-report",
  "game-asset-intake",
  "game-gen-brief",
  "game-model-pipeline",
  "game-adr",
  "game-gdd-sync",
  "game-perf-pass",
  "game-release-check",
  "game-publish-repo",
  "game-triage-issues",
  "game-ai",
  "game-procgen",
];

describe("game-dev skills", () => {
  it("has exactly the curated set, each with a valid manifest matching its folder", () => {
    for (const id of GAME_DEV_SKILLS) {
      const directory = join(process.cwd(), "skills", id);
      expect(existsSync(join(directory, "SKILL.md"))).toBe(true);
      const manifest = parseSkillManifest(
        JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")),
        directory,
      );
      expect(manifest.id).toBe(id);
      expect(manifest.defaultEnabled).toBe(true);
      expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(manifest.triggerTerms.length).toBeGreaterThan(0);
    }
  });

  it("is discovered as bundled skills with frontmatter and game-kit attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    for (const id of GAME_DEV_SKILLS) {
      const found = skills.find((skill) => skill.manifest.id === id);
      expect(found).toBeDefined();
      expect(found?.instructions).toContain(`---\nname: ${id}`);
      expect(found?.instructions).toContain("adapted from claude-code-game-kit");
      expect(found?.instructions).toContain("https://github.com/Er2oneousbit/claude-code-game-kit");
      expect(found?.instructions).toContain("MIT license");
    }
  });
});
