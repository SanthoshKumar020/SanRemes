import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "letterpress";

describe("letterpress skill", () => {
  it("has a valid manifest matching its folder", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    expect(existsSync(join(directory, "SKILL.md"))).toBe(true);
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")), directory);
    expect(manifest.id).toBe(SKILL_ID);
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.triggerTerms.length).toBeGreaterThan(0);
  });

  it("is discovered as a bundled skill with frontmatter and Letterpress attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === SKILL_ID);
    expect(found).toBeDefined();
    expect(found?.instructions).toContain(`---\nname: ${SKILL_ID}`);
    expect(found?.instructions).toContain("adapted from the Letterpress plugin pattern");
    expect(found?.instructions).toContain("https://github.com/Dgardenhire/hermes-letterpress");
    expect(found?.instructions).toContain("MIT license");
  });

  it("offers itself as a slash command without shadowing a built-in", () => {
    expect(offersSkillCommand(SKILL_ID)).toBe(true);
  });

  it("mounts on document-to-deck phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    for (const text of ["turn these documents into a deck", "make a one-pager from this report"]) {
      expect(ids(text), text).toContain(SKILL_ID);
    }
  });

  it("states the mandatory tracing rule and the existing TTS path, and builds no new audio pipeline", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("This rule is mandatory");
    expect(text).toContain("Dropped:");
    expect(text).toContain("no source found in the supplied documents");
    expect(text).toContain("POST /api/tts/speak");
    expect(text).toContain("No new audio pipeline is built here");
    expect(text).toMatch(/Never\s+invent\s+brand\s+assets/);
  });
});
