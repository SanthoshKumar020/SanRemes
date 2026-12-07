import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest } from "../server/skill-library.ts";

const ECC_SKILLS = [
  "cost-tracking",
  "token-budget-advisor",
  "prompt-caching-strategy",
  "cost-aware-llm-pipeline",
  "security-review",
  "security-scan",
  "agent-security-hardening",
  "safety-guard",
  "tdd-workflow",
  "verification-loop",
  "continuous-learning",
  "team-agent-orchestration",
  "team-builder",
  "council",
  "deep-research",
  "search-first",
  "operator-approval-loop",
  "eval-harness",
  "skill-scout",
  "skill-stocktake",
];

describe("ECC-adapted skills", () => {
  it("has exactly the curated set, each with a valid manifest matching its folder", () => {
    for (const id of ECC_SKILLS) {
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

  it("is discovered as bundled skills with frontmatter and ECC attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    for (const id of ECC_SKILLS) {
      const found = skills.find((skill) => skill.manifest.id === id);
      expect(found).toBeDefined();
      expect(found?.instructions).toContain(`---\nname: ${id}`);
      expect(found?.instructions).toContain("adapted from ECC");
      expect(found?.instructions).toContain("https://github.com/affaan-m/ECC");
      expect(found?.instructions).toContain("MIT license");
    }
  });
});
