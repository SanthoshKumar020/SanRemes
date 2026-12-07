import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateInstalledSkills, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "office-hours";

const SIX_QUESTIONS = [
  "Who exactly has this problem?",
  "What do they do today instead?",
  "Why now?",
  "What is the smallest proof this is worth building?",
  "What would make you kill this idea?",
  "What does done look like?",
];

describe("office-hours skill", () => {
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
    expect(text).toContain("license: MIT");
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
    expect(ids("run office hours on this idea")).toContain(SKILL_ID);
    expect(ids("validate this idea before I build it")).toContain(SKILL_ID);
    expect(ids("is this idea worth building")).toContain(SKILL_ID);
    expect(ids("should I build this")).toContain(SKILL_ID);
  });

  it("asks the six forcing questions, one at a time, in plain language", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    for (const question of SIX_QUESTIONS) expect(text).toContain(question);
    expect(text).toContain("one at a time");
    expect(text).toContain("One question per message");
  });

  it("says a weak idea plainly and writes a design doc later skills read", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("Never cheerlead a weak idea");
    expect(text).toContain("KILL");
    expect(text).toContain("NARROW");
    expect(text).toContain("design doc");
    expect(text).toContain("assets/design-doc-template.md");
    expect(text).toContain("Unknown");
    expect(text).toContain("pattern is adapted from gstack /office-hours (MIT)");
  });

  it("ships the design-doc template the skill names", () => {
    const template = join(process.cwd(), "skills", SKILL_ID, "assets", "design-doc-template.md");
    expect(existsSync(template)).toBe(true);
    const text = readFileSync(template, "utf8");
    expect(text).toContain("Verdict: BUILD / NARROW / KILL");
    expect(text).toContain("Who exactly has this problem?");
    expect(text).toContain("What would make us kill this idea?");
    expect(text).toContain("What does done look like?");
  });

  it("passes the skill validator with no trigger overlap against the review neighbours", () => {
    const names = ["office-hours", "plan-review", "ponytail-review", "verified-build", "verification-loop", "council"];
    const raws = names.map((name) => ({
      name,
      raw: readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8"),
    }));
    const mine = validateSkillMd(raws[0]!.raw, "office-hours");
    expect(mine).toEqual([]);
    expect(validateInstalledSkills(raws.slice(0, 2))).toEqual([]);
    const parsed = raws.map(({ name, raw }) => {
      const description = raw.split("\n").find((line) => line.startsWith("description: "))!;
      return { name, description: JSON.parse(description.slice("description: ".length)) as string };
    });
    const overlaps = findTriggerOverlaps(parsed).filter(
      (overlap) => overlap.a === SKILL_ID || overlap.b === SKILL_ID,
    );
    expect(overlaps).toEqual([]);
  });
});
