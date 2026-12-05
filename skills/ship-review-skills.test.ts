import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "ship-review";

describe("ship review skill", () => {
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
    expect(ids("run a ship review on this branch")).toContain(SKILL_ID);
    expect(ids("staff engineer review of this change")).toContain(SKILL_ID);
    expect(ids("give me a ship-review before merging")).toContain(SKILL_ID);
  });

  it("does not steal the verified-build trigger", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("ready to ship")).not.toContain(SKILL_ID);
  });

  it("has no trigger overlap with the neighbouring review skills", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const overlaps = findTriggerOverlaps(
      skills.map((skill) => ({ name: skill.manifest.id, description: skill.manifest.description })),
    );
    expect(overlaps.filter((overlap) => overlap.a === SKILL_ID || overlap.b === SKILL_ID)).toEqual([]);
  });

  it("reads the code the change touches, not just the diff", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("callers of every changed function");
    expect(text).toContain("functions it calls");
    expect(text).toContain("A change can break code it does not touch");
    expect(text).toContain("bugs");
    expect(text).toContain("risk");
    expect(text).toContain("scale");
    expect(text).toContain("Must fix");
    expect(text).toContain("Not checked");
  });

  it("states how it differs from ponytail-review", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("ponytail-review");
    expect(text).toContain("How this differs from ponytail-review");
    expect(text).toContain("quick single pass");
  });

  it("requires a second model and an evidence report", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    const text = readFileSync(join(directory, "SKILL.md"), "utf8");
    expect(text).toContain("references/second-reviewer.md");
    expect(text).toContain("references/report-format.md");
    expect(text).toContain("verify/reports/<slug>.json");
    expect(text).toContain("shared/verification-report.ts");
    expect(text).toContain("failing run on record");
    expect(existsSync(join(directory, "references", "second-reviewer.md"))).toBe(true);
    expect(existsSync(join(directory, "references", "report-format.md"))).toBe(true);
    const second = readFileSync(join(directory, "references", "second-reviewer.md"), "utf8");
    expect(second).toContain("different bot or model");
    expect(second).toContain("Not checked");
    expect(second).toContain("solo");
    const format = readFileSync(join(directory, "references", "report-format.md"), "utf8");
    expect(format).toContain("verify/reports/<slug>.json");
    expect(format).toContain("ledgerRefs");
    expect(format).toContain("planted-bug");
  });
});
