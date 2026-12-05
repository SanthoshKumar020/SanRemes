import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "recovery-peer";

describe("recovery-peer skill", () => {
  it("has a valid manifest matching its folder", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    expect(existsSync(join(directory, "SKILL.md"))).toBe(true);
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")), directory);
    expect(manifest.id).toBe(SKILL_ID);
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.triggerTerms.length).toBeGreaterThan(0);
  });

  it("is discovered as a bundled skill with frontmatter and Nexus attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === SKILL_ID);
    expect(found).toBeDefined();
    expect(found?.instructions).toContain(`---\nname: ${SKILL_ID}`);
    expect(found?.instructions).toContain("adapted from the Nexus Recovery Peer plugin pattern");
    expect(found?.instructions).toContain("https://github.com/rezaaibox-ui/nexus-recovery-peer");
    expect(found?.instructions).toContain("MIT license");
  });

  it("offers itself as a slash command without shadowing a built-in", () => {
    expect(offersSkillCommand(SKILL_ID)).toBe(true);
  });

  it("mounts on repeated-failure phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    for (const text of ["this tool keeps failing", "the delegated child failed, get a peer suggestion"]) {
      expect(ids(text), text).toContain(SKILL_ID);
    }
  });

  it("states the bound: one suggestion per failure, recorded not auto-applied, no takeover, no retry loop", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("At most one peer suggestion per failure");
    expect(text).toContain("never takes over the turn");
    expect(text).toContain("recorded, not auto-applied");
    expect(text).toContain("no second peer, no auto-retry");
  });
});
