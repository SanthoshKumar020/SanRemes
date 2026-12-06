import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { scanSkillText } from "../shared/skill-md.ts";
import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "sanremes-release";

describe("sanremes release skill", () => {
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
    expect(ids("ship v0.1.41")).toContain(SKILL_ID);
    expect(ids("release the new version")).toContain(SKILL_ID);
    expect(ids("verify the release installer files")).toContain(SKILL_ID);
    expect(ids("publish v0.1.42")).toContain(SKILL_ID);
  });

  it("does not mount on a plain merge or a changelog question", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("merge this branch")).not.toContain(SKILL_ID);
    expect(ids("fix the build error")).not.toContain(SKILL_ID);
    expect(ids("what changed in v0.1.40")).not.toContain(SKILL_ID);
    expect(ids("deploy the website")).not.toContain(SKILL_ID);
  });

  it("has no trigger overlap with the installed skills", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const overlaps = findTriggerOverlaps(
      skills.map((skill) => ({ name: skill.manifest.id, description: skill.manifest.description })),
    );
    expect(overlaps.filter((overlap) => overlap.a === SKILL_ID || overlap.b === SKILL_ID)).toEqual([]);
  });

  it("encodes the unpiped-build rule, the three Windows files, and the verify gate", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("Never pipe build output through `grep | head`");
    expect(text).toContain(".exe.blockmap");
    expect(text).toContain("latest.yml");
    expect(text).toContain("verify-release.py");
    expect(text).toContain("Never claim a release is verified unless `verify-release.py` exited 0");
    expect(text).toContain("website-only");
  });

  it("ships the check scripts and the references, and none of them trip the security scan", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    for (const file of [
      "SKILL.md",
      "scripts/check-build.py",
      "scripts/verify-release.py",
      "references/deploy-chain.md",
      "references/windows-files.md",
      "references/distribution.md",
    ]) {
      expect(existsSync(join(directory, file))).toBe(true);
      expect(scanSkillText(readFileSync(join(directory, file), "utf8"))).toEqual([]);
    }
  });
});
