import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { scanSkillText } from "../shared/skill-md.ts";
import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "zero-signal-video-pipeline";

describe("zero signal video pipeline skill", () => {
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
    expect(ids("make the next video episode")).toContain(SKILL_ID);
    expect(ids("build a Zero Signal shot")).toContain(SKILL_ID);
    expect(ids("fix this generated clip")).toContain(SKILL_ID);
  });

  it("does not mount on stills or scripts alone", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("generate a poster image")).not.toContain(SKILL_ID);
    expect(ids("write a video script")).not.toContain(SKILL_ID);
    expect(ids("list my video tools")).not.toContain(SKILL_ID);
  });

  it("has no trigger overlap with the installed skills", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const overlaps = findTriggerOverlaps(
      skills.map((skill) => ({ name: skill.manifest.id, description: skill.manifest.description })),
    );
    expect(overlaps.filter((overlap) => overlap.a === SKILL_ID || overlap.b === SKILL_ID)).toEqual([]);
  });

  it("encodes voice-first ordering, frame chaining, the frame-15 audit, and the mix", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("all dialogue before animating");
    expect(text).toContain("last frame is clip N+1's first frame");
    expect(text).toContain("frame ~15");
    expect(text).toContain("outliers instead of rewording prompts");
    expect(text).toContain("−16 to −14");
    expect(text).toContain("FontSize=11");
  });

  it("ships the check scripts, references, and assets, and none trip the security scan", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    for (const file of [
      "SKILL.md",
      "scripts/audit-frame.py",
      "scripts/mix-check.py",
      "references/identity-kit.md",
      "references/voice-lock.md",
      "references/mix-spec.md",
      "references/tamil-subtitles.md",
      "assets/shot-card-template.md",
      "assets/verbatim-block-template.md",
    ]) {
      expect(existsSync(join(directory, file))).toBe(true);
      expect(scanSkillText(readFileSync(join(directory, file), "utf8"))).toEqual([]);
    }
  });
});
