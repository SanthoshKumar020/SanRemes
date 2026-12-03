import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";
import { findTriggerOverlaps, validateInstalledSkills, validateSkillMd } from "../shared/skill-validate.ts";

const SKILL_ID = "plan-review";

describe("plan-review skill", () => {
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
    expect(ids("run a plan review on this plan")).toContain(SKILL_ID);
    expect(ids("review this plan before I build it")).toContain(SKILL_ID);
    expect(ids("is this plan worth building")).toContain(SKILL_ID);
  });

  it("reads plan.md first and runs a CEO, design, and eng panel", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("Read `plan.md` first");
    expect(text).toContain("before any code is written");
    expect(text).toContain("CEO review");
    expect(text).toContain("Design review");
    expect(text).toContain("Eng review");
    expect(text).toContain("Is it worth building?");
    expect(text).toContain("Will people get it?");
    expect(text).toContain("Will it hold up?");
  });

  it("records every verdict and blocking question in the plan", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("GO / GO WITH CHANGES / STOP");
    expect(text).toContain("Append a review section to `plan.md`");
    expect(text).toContain("## Plan review");
    expect(text).toContain("[BLOCKING]");
    expect(text).toContain("Overall is STOP if any reviewer says STOP");
    expect(text).toContain("Only genuine taste calls go to the person");
    expect(text).toContain("pattern is adapted from gstack /autoplan + /plan-ceo-review + /plan-eng-review (MIT)");
  });

  it("passes the skill validator with no trigger overlap against the review neighbours", () => {
    const names = ["office-hours", "plan-review", "ponytail-review", "verified-build", "verification-loop", "council"];
    const raws = names.map((name) => ({
      name,
      raw: readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8"),
    }));
    expect(validateSkillMd(raws[1]!.raw, "plan-review")).toEqual([]);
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
