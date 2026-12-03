import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "awwwards-audit";

describe("awwwards audit skill", () => {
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
    expect(ids("score my site against awwwards")).toContain(SKILL_ID);
    expect(ids("is this site awwwards-worthy")).toContain(SKILL_ID);
    expect(ids("run a design audit on this site")).toContain(SKILL_ID);
  });

  it("is audit-only and fixture-routed, never a live-URL audit", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("fixture");
    expect(text).toContain("unmeasured");
    expect(text).toContain("LCP < 1.5s");
    expect(text).toContain("CLS < 0.05");
    expect(text).toContain("INP < 100ms");
    expect(text).not.toContain("chrome-devtools-axi");
    expect(text).not.toContain("example.com");
    expect(text.toLowerCase()).not.toContain("https://example");
  });
});
