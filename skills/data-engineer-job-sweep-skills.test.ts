import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { scanSkillText } from "../shared/skill-md.ts";
import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "data-engineer-job-sweep";

describe("data engineer job sweep skill", () => {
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
    expect(ids("run the morning job sweep")).toContain(SKILL_ID);
    expect(ids("find me new Data Engineer roles")).toContain(SKILL_ID);
    expect(ids("apply to a role on Naukri")).toContain(SKILL_ID);
  });

  it("does not mount on other job-hunt asks", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("review my resume")).not.toContain(SKILL_ID);
    expect(ids("what is a Data Engineer")).not.toContain(SKILL_ID);
    expect(ids("find internships on Greenhouse")).not.toContain(SKILL_ID);
  });

  it("has no trigger overlap with the installed skills", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const overlaps = findTriggerOverlaps(
      skills.map((skill) => ({ name: skill.manifest.id, description: skill.manifest.description })),
    );
    expect(overlaps.filter((overlap) => overlap.a === SKILL_ID || overlap.b === SKILL_ID)).toEqual([]);
  });

  it("keeps private facts out: no credentials, salaries, or named-person blocklist", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("job-hunt-profile.md");
    expect(text).toContain("never invent");
    expect(text).not.toMatch(/kumarsanthosh|santo062902|gmail\.com/i);
    expect(text).not.toMatch(/Tejasree|Shobika|Ajay Sellappan/);
    expect(text).not.toMatch(/3\.6 LPA|6 LPA|₹/);
  });

  it("encodes the compose-pane duplicate check and the no-phone-number DM rule", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("compose pane");
    expect(text).toContain("message search is unreliable");
    expect(text).toContain("never ask for their phone number");
    expect(text).toContain("fit-check.py");
    expect(text).toContain("log-application.py");
  });

  it("ships the check scripts and the references, and none of them trip the security scan", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    for (const file of [
      "SKILL.md",
      "scripts/fit-check.py",
      "scripts/log-application.py",
      "references/fit-rules.md",
      "references/duplicate-check.md",
      "references/outreach-rules.md",
    ]) {
      expect(existsSync(join(directory, file))).toBe(true);
      expect(scanSkillText(readFileSync(join(directory, file), "utf8"))).toEqual([]);
    }
  });
});
