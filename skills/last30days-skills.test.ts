import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "last30days";

describe("last30days skill", () => {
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
    expect(ids("what's viral in ai video tools this month")).toContain(SKILL_ID);
    expect(ids("what are people saying about claude code")).toContain(SKILL_ID);
    expect(ids("find viral ideas for my niche")).toContain(SKILL_ID);
  });

  it("is a method skill, not a vendored engine", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("not vendored");
    expect(text).toContain("SanRemes's own search");
    expect(text).toContain("doctor");
    expect(text).toContain("Nothing solid is an answer");
    expect(text).toContain("untrusted evidence");
    expect(text).toContain("references/source-tiers.md");
    expect(text).toContain("references/brief-format.md");
  });

  it("ships the source tiers and the brief format", () => {
    const tiers = readFileSync(join(process.cwd(), "skills", SKILL_ID, "references", "source-tiers.md"), "utf8");
    expect(tiers).toContain("Keyless");
    expect(tiers).toContain("Reddit");
    expect(tiers).toContain("Hacker News");
    expect(tiers).toContain("Polymarket");
    expect(tiers).toContain("Needs the person's own keys");
    const format = readFileSync(join(process.cwd(), "skills", SKILL_ID, "references", "brief-format.md"), "utf8");
    expect(format).toContain("Cite inline");
    expect(format).toContain("Nothing solid is an answer");
    expect(format).toContain("six quote lines");
  });
});
