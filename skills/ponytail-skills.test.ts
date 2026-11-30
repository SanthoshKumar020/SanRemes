import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand, parseSkillCommand, skillCommandTurnText } from "../shared/skill-command.ts";

const PONYTAIL_SKILLS = ["ponytail", "ponytail-review", "ponytail-audit"];

describe("ponytail skills", () => {
  it("has exactly the curated set, each with a valid manifest matching its folder", () => {
    for (const id of PONYTAIL_SKILLS) {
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

  it("is discovered as bundled skills with frontmatter and ponytail attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    for (const id of PONYTAIL_SKILLS) {
      const found = skills.find((skill) => skill.manifest.id === id);
      expect(found).toBeDefined();
      expect(found?.instructions).toContain(`---\nname: ${id}`);
      expect(found?.instructions).toContain("adapted from ponytail");
      expect(found?.instructions).toContain("https://github.com/DietrichGebert/ponytail");
      expect(found?.instructions).toContain("MIT license");
    }
  });

  it("offers each one as a slash command without shadowing a built-in", () => {
    for (const id of PONYTAIL_SKILLS) expect(offersSkillCommand(id)).toBe(true);
  });

  it("mounts the behaviour layer on lazy-dev phrasing, and the review and audit on their own phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    for (const text of ["be lazy about this", "give me the simplest solution", "yagni — cut what we do not need"]) {
      expect(ids(text), text).toContain("ponytail");
    }
    expect(ids("please review my changes")).toContain("ponytail-review");
    expect(ids("audit the whole repo for us")).toContain("ponytail-audit");
  });

  it("never mounts the behaviour layer on a review or audit command, whose prompt says to change no code", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("ponytail review the uncommitted changes")).toContain("ponytail-review");
    expect(ids("ponytail review the uncommitted changes")).not.toContain("ponytail");
    expect(ids("ponytail audit the repo")).toContain("ponytail-audit");
    expect(ids("ponytail audit the repo")).not.toContain("ponytail");
  });

  it("runs /ponytail-review and /ponytail-audit as slash commands with the request attached", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const names = skills.map((skill) => skill.manifest.id);
    const files = new Map(skills.map((skill) => [skill.manifest.id, join(skill.directory, "SKILL.md")]));
    expect(parseSkillCommand("/ponytail-review uncommitted", names)).toEqual({ name: "ponytail-review", request: "uncommitted" });
    expect(parseSkillCommand("/ponytail-audit server", names)).toEqual({ name: "ponytail-audit", request: "server" });
    const expanded = skillCommandTurnText("/ponytail-review uncommitted", files, "/ponytail-review uncommitted", true);
    expect(expanded).toContain("ponytail-review");
    expect(expanded).toContain("Request: uncommitted");
  });
});
