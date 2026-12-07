import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand, parseSkillCommand } from "../shared/skill-command.ts";

const AGENT_REACH_SKILLS = ["agent-reach"];

describe("agent-reach skill", () => {
  it("has a valid manifest matching its folder", () => {
    for (const id of AGENT_REACH_SKILLS) {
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

  it("is discovered as a bundled skill with frontmatter and agent-reach attribution", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    for (const id of AGENT_REACH_SKILLS) {
      const found = skills.find((skill) => skill.manifest.id === id);
      expect(found).toBeDefined();
      expect(found?.instructions).toContain(`---\nname: ${id}`);
      expect(found?.instructions).toContain("adapted from agent-reach");
      expect(found?.instructions).toContain("https://github.com/Panniantong/agent-reach");
      expect(found?.instructions).toContain("MIT license");
    }
  });

  it("offers itself as a slash command without shadowing a built-in", () => {
    for (const id of AGENT_REACH_SKILLS) expect(offersSkillCommand(id)).toBe(true);
  });

  it("mounts on research phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    for (const text of ["use agent reach to read this page", "read the web for me", "get the youtube transcript of this video"]) {
      expect(ids(text), text).toContain("agent-reach");
    }
  });

  it("runs /agent-reach as a slash command with the request attached", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const names = skills.map((skill) => skill.manifest.id);
    expect(parseSkillCommand("/agent-reach read https://example.com", names)).toEqual({ name: "agent-reach", request: "read https://example.com" });
  });
});
