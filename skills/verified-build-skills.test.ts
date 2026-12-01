import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const REFERENCES = ["properties.md", "finish.md", "modes.md", "example-tip-splitter.md"];

describe("verified build skill", () => {
  it("has a valid manifest matching its folder", () => {
    const directory = join(process.cwd(), "skills", "verified-build");
    expect(existsSync(join(directory, "SKILL.md"))).toBe(true);
    const manifest = parseSkillManifest(
      JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")),
      directory,
    );
    expect(manifest.id).toBe("verified-build");
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.triggerTerms.length).toBeGreaterThan(0);
    const frontmatter = readFileSync(join(directory, "SKILL.md"), "utf8");
    expect(frontmatter).toContain("---\nname: verified-build");
    expect(frontmatter).toContain(`description: "${manifest.description}"`);
    expect(frontmatter).toContain("Lite by default");
  });

  it("is discovered as a bundled skill with frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === "verified-build");
    expect(found).toBeDefined();
    expect(found?.instructions).toContain("---\nname: verified-build");
  });

  it("offers itself as a slash command without shadowing a built-in", () => {
    expect(offersSkillCommand("verified-build")).toBe(true);
  });

  it("mounts on its own phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const mounted = selectBundledSkills("run a verified build on this feature", [], skills);
    expect(mounted.some((skill) => skill.manifest.id === "verified-build")).toBe(true);
  });

  it("ships every reference the skill file names, plus its attribution", () => {
    const directory = join(process.cwd(), "skills", "verified-build");
    for (const reference of REFERENCES) {
      expect(existsSync(join(directory, "references", reference))).toBe(true);
    }
    const notice = readFileSync(join(directory, "NOTICE.md"), "utf8");
    expect(notice).toContain("https://github.com/DeadInternetStudios/100x-engineer-skill");
    expect(notice).toContain("MIT License");
    const example = readFileSync(join(directory, "references", "example-tip-splitter.md"), "utf8");
    expect(example).toContain("set-bill(100), set-people(3), compute");
  });
});
