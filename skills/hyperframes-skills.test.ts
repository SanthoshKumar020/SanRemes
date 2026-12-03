import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "hyperframes";

describe("hyperframes skill", () => {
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
    expect(ids("render this composition with hyperframes")).toContain(SKILL_ID);
    expect(ids("html to mp4 render")).toContain(SKILL_ID);
  });

  it("is the render half only, and points at the authoring half", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("motion-graphics");
    expect(text).toContain("server/motion-hyperframes.ts");
    expect(text).toContain("system-local-video");
    expect(text).toContain("references/contract.md");
    expect(text).toContain("references/cli-loop.md");
    expect(text).toContain("opt-in only");
    expect(text).toContain("never pretend a render happened");
  });

  it("ships the contract and the CLI loop", () => {
    const contract = readFileSync(
      join(process.cwd(), "skills", SKILL_ID, "references", "contract.md"),
      "utf8",
    );
    expect(contract).toContain("pure function");
    expect(contract).toContain("1080x1920");
    const loop = readFileSync(
      join(process.cwd(), "skills", SKILL_ID, "references", "cli-loop.md"),
      "utf8",
    );
    expect(loop).toContain("Node 22");
    expect(loop).toContain("SANREMES_HYPERFRAMES_CLI");
    expect(loop).toContain("SANREMES_FFMPEG_PATH");
  });
});
