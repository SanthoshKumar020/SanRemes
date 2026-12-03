import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "poteto-mode";

describe("poteto-mode skill", () => {
  it("has a valid manifest matching its folder", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID);
    expect(existsSync(join(directory, "SKILL.md"))).toBe(true);
    const manifest = parseSkillManifest(JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8")), directory);
    expect(manifest.id).toBe(SKILL_ID);
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.triggerTerms.length).toBeGreaterThan(0);
  });

  it("is discovered as a bundled skill with frontmatter and pstack attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const found = skills.find((skill) => skill.manifest.id === SKILL_ID);
    expect(found).toBeDefined();
    expect(found?.instructions).toContain(`---\nname: ${SKILL_ID}`);
    expect(found?.instructions).toContain("adapted from the pstack plugin pattern");
    expect(found?.instructions).toContain("https://github.com/Cloeille/pstack");
    expect(found?.instructions).toContain("MIT license");
  });

  it("offers itself as a slash command without shadowing a built-in", () => {
    expect(offersSkillCommand(SKILL_ID)).toBe(true);
  });

  it("mounts on rigor phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    for (const text of ["interrogate this plan before it runs", "give this an architecture review", "unslop this output"]) {
      expect(ids(text), text).toContain(SKILL_ID);
    }
  });

  it("covers the core plus exactly the five mapped playbooks, and names what it does not build", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    for (const playbook of ["architect", "interrogate", "unslop", "how", "swarm"]) {
      expect(text).toContain(`Playbook: ${playbook}`);
    }
    expect(text).toContain("Only this subset is built");
    expect(text).toContain("team-agent-orchestration");
  });
});
