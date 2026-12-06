import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { scanSkillText } from "../shared/skill-md.ts";
import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "repo-review-triage";

describe("repo review triage skill", () => {
  it("has a valid manifest matching its folder and frontmatter", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    expect(existsSync(join(directory, "SKILL.md"))).toBe(true);
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")),
      directory,
    );
    expect(manifest.id).toBe(SKILL_ID);
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.triggerTerms.length).toBeGreaterThan(0);
    const text = readFileSync(join(directory, "SKILL.md"), "utf8");
    expect(text).toContain(`---\nname: ${SKILL_ID}`);
    expect(text).toContain(`description: "${manifest.description}"`);
    expect(validateSkillMd(text, SKILL_ID)).toEqual([]);
  });

  it("is discovered as a bundled skill with frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === SKILL_ID);
    expect(found).toBeDefined();
    expect(found?.instructions).toContain(`---\nname: ${SKILL_ID}`);
  });

  it("offers a slash command without shadowing a built-in", () => {
    expect(offersSkillCommand(SKILL_ID)).toBe(true);
  });

  it("mounts on its own phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("triage this repo review")).toContain(SKILL_ID);
    expect(ids("work through the review findings")).toContain(SKILL_ID);
    expect(ids("run a review triage")).toContain(SKILL_ID);
  });

  it("does not mount on a quick diff review", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("give this diff a quick look")).not.toContain(SKILL_ID);
    expect(ids("review my plan before I build")).not.toContain(SKILL_ID);
    expect(ids("ship this release")).not.toContain(SKILL_ID);
  });

  it("has no trigger overlap with the installed skills", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const overlaps = findTriggerOverlaps(
      skills.map((skill) => ({ name: skill.manifest.id, description: skill.manifest.description })),
    );
    expect(overlaps.filter((overlap) => overlap.a === SKILL_ID || overlap.b === SKILL_ID)).toEqual([]);
  });

  it("encodes the three buckets, the worktree rule, and the two-list report", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("needs-decision");
    expect(text).toContain("worktree per coordinator");
    expect(text).toContain("per file per message");
    expect(text).toContain("Two lists must never be merged");
    expect(text).toContain("triage-count.py");
    expect(text).toContain("cap-check.py");
  });

  it("ships the check scripts, references, and asset, and none trip the security scan", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    for (const file of [
      "SKILL.md",
      "scripts/triage-count.py",
      "scripts/cap-check.py",
      "references/triage-format.md",
      "references/worktree-rules.md",
      "assets/triage-report-template.md",
    ]) {
      expect(existsSync(join(directory, file))).toBe(true);
      expect(scanSkillText(readFileSync(join(directory, file), "utf8"))).toEqual([]);
    }
  });
});
