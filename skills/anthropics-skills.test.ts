import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { validateInstalledSkills } from "../shared/skill-validate.ts";
import { loadBundledSkills, parseSkillManifest } from "../server/skill-library.ts";

const NEW_SKILLS = ["mcp-builder", "webapp-testing", "frontend-design", "canvas-design", "theme-factory"];
const THEMES = [
  "ocean-depths",
  "sunset-boulevard",
  "forest-canopy",
  "modern-minimalist",
  "golden-hour",
  "arctic-frost",
  "desert-rose",
  "tech-innovation",
  "botanical-garden",
  "midnight-galaxy",
];

describe("anthropics skills", () => {
  it.each(NEW_SKILLS)("has a valid manifest whose id matches its folder (%s)", (name) => {
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(process.cwd(), "skills", name, "manifest.json"), "utf8")),
      join(process.cwd(), "skills", name),
    );
    expect(manifest.id).toBe(name);
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.triggerTerms.length).toBeGreaterThan(0);
  });

  it.each(NEW_SKILLS)("is discovered as a bundled skill (%s)", (name) => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === name);
    expect(found?.instructions).toContain(`---\nname: ${name}`);
  });

  it("passes the validator together with the installed document skills, with no trigger overlaps", () => {
    const names = ["pdf", "word", "excel", "powerpoint", "skill-creator", ...NEW_SKILLS];
    const skills = names.map((name) => ({
      name,
      raw: readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8"),
    }));
    expect(validateInstalledSkills(skills)).toEqual([]);
  });

  it("theme-factory ships all ten themes, each with a palette and fonts", () => {
    for (const theme of THEMES) {
      const path = join(process.cwd(), "skills", "theme-factory", "themes", `${theme}.md`);
      expect(existsSync(path)).toBe(true);
      const raw = readFileSync(path, "utf8");
      expect(raw).toMatch(/## Color Palette/);
      expect(raw).toMatch(/## Typography/);
      expect(raw.match(/#[0-9a-f]{6}/gi)?.length).toBeGreaterThanOrEqual(4);
    }
    expect(readdirSync(join(process.cwd(), "skills", "theme-factory", "themes"))).toHaveLength(10);
  });
});
