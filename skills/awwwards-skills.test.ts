import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "awwwards";

const REFERENCES = [
  "02-concept",
  "03-typography",
  "04-color-and-layout",
  "05-motion",
  "06-stack",
  "07-scroll",
  "08-webgl",
  "09-transitions",
  "10-interactions",
  "11-performance",
  "12-accessibility",
  "13-responsive",
  "16-submission",
  "17-video",
  "18-deepdive",
  "19-scroll-scrub",
];

describe("awwwards skill", () => {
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
    expect(ids("build me an awwwards-level site")).toContain(SKILL_ID);
    expect(ids("I want an award-winning site for my studio")).toContain(SKILL_ID);
    expect(ids("build a premium landing page")).toContain(SKILL_ID);
    expect(ids("a signature scroll experience for the launch")).toContain(SKILL_ID);
  });

  it("covers the 8 phases and hands Phase 6 to the audit skill", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    for (const phase of [
      "Phase 0 — Brief & concept",
      "Phase 1 — Art direction system",
      "Phase 2 — Signature moment",
      "Phase 3 — Build",
      "Phase 4 — Craft pass",
      "Phase 5 — Hardening",
      "Phase 6 — Self-score & audit loop",
      "Phase 7 — Submission",
    ]) {
      expect(text).toContain(phase);
    }
    expect(text).toContain("awwwards-audit");
    expect(text).toContain("60fps sustained");
    expect(text).toContain("LCP < 1.5s");
  });

  it("ships every build reference, adapted and fixture-routed", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID, "references");
    for (const ref of REFERENCES) {
      const file = join(directory, `${ref}.md`);
      expect(existsSync(file)).toBe(true);
      const text = readFileSync(file, "utf8");
      expect(text).not.toContain("chrome-devtools-axi");
      expect(text).not.toContain("example.com");
    }
    // No duplicated audit references: scoring, anti-patterns and the audit
    // procedure live in the awwwards-audit skill, not here.
    expect(readdirSync(directory).map((f) => f.replace(/\.md$/, ""))).toEqual(
      expect.arrayContaining(REFERENCES),
    );
    expect(existsSync(join(directory, "01-scoring.md"))).toBe(false);
    expect(existsSync(join(directory, "14-anti-patterns.md"))).toBe(false);
    expect(existsSync(join(directory, "15-audit.md"))).toBe(false);
  });

  it("ships a real starter template and the skill points at it", () => {
    const base = join(process.cwd(), "skills", SKILL_ID, "assets", "templates", "starter");
    for (const file of ["index.html", "main.js", "styles.css"]) {
      expect(existsSync(join(base, file))).toBe(true);
    }
    const skill = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(skill).toContain("assets/templates/starter/");
    const main = readFileSync(join(base, "main.js"), "utf8");
    expect(main).toContain("Lenis");
    expect(main).toContain("initPreloader");
    expect(main).toContain("prefers-reduced-motion");
    const styles = readFileSync(join(base, "styles.css"), "utf8");
    expect(styles).toContain("--step-0");
    expect(styles).toContain("oklch");
  });
});
