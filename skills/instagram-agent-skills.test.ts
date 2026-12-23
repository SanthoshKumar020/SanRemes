import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const SKILL_ID = "instagram-agent";

const LANES = [
  "ig-reel",
  "ig-viral",
  "ig-caption",
  "ig-carousel",
  "ig-story",
  "ig-profile",
  "ig-plan",
  "ig-human",
  "ig-comment",
  "ig-reply",
  "ig-dm",
  "ig-repurpose",
  "ig-audit",
];

const SCRIPTS = ["hookscore.py", "beats.py", "caption.py", "humanize.py", "detect.py", "swipe.py"];

describe("instagram-agent skill", () => {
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
    expect(ids("write a reel about my pricing mistake")).toContain(SKILL_ID);
    expect(ids("write the caption for this reel")).toContain(SKILL_ID);
    expect(ids("plan my week on instagram")).toContain(SKILL_ID);
    expect(ids("humanize this caption")).toContain(SKILL_ID);
    expect(ids("audit my content, what is working")).toContain(SKILL_ID);
  });

  it("states the hard rule: the skills write, the person posts", () => {
    const text = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    expect(text).toContain("These skills write. The person posts.");
    expect(text).toContain("instagram-cli");
    expect(text).toContain("post-feed");
    expect(text).toContain("hashtag");
    expect(text).toContain("five");
    expect(text).toContain("voice.md");
  });

  it("ships all thirteen lane references", () => {
    const directory = join(process.cwd(), "skills", SKILL_ID, "references");
    for (const lane of LANES) {
      const file = join(directory, `${lane}.md`);
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toContain(`# ${lane}`);
    }
    const skill = readFileSync(join(process.cwd(), "skills", SKILL_ID, "SKILL.md"), "utf8");
    for (const lane of LANES) {
      expect(skill).toContain(`references/${lane}.md`);
    }
  });

  it("ships 26 hook formulas with the data every lane needs", () => {
    const hooks = JSON.parse(
      readFileSync(join(process.cwd(), "skills", SKILL_ID, "assets", "hooks.json"), "utf8"),
    );
    expect(hooks.hooks).toHaveLength(26);
    const ids = hooks.hooks.map((h: { id: number }) => h.id).sort((a: number, b: number) => a - b);
    expect(ids).toEqual(Array.from({ length: 26 }, (_, i) => i + 1));
    expect([...hooks.classify_order].sort((a: number, b: number) => a - b)).toEqual(ids);
    for (const hook of hooks.hooks) {
      for (const field of ["name", "template", "example", "on_screen", "best_for", "trap"]) {
        expect(typeof hook[field]).toBe("string");
        expect(hook[field].length).toBeGreaterThan(0);
      }
      expect(Array.isArray(hook.keywords)).toBe(true);
      expect(hook.keywords.length).toBeGreaterThan(0);
    }
  });

  it("ships a 100-point profile rubric", () => {
    const rubric = JSON.parse(
      readFileSync(join(process.cwd(), "skills", SKILL_ID, "assets", "rubric.json"), "utf8"),
    );
    expect(rubric.items).toHaveLength(12);
    expect(rubric.items.reduce((sum: number, item: { points: number }) => sum + item.points, 0)).toBe(100);
    for (const item of rubric.items) {
      expect(item.full_marks.length).toBeGreaterThan(0);
      expect(item.common_fail.length).toBeGreaterThan(0);
    }
  });

  it("ships a slop lexicon and a voice template", () => {
    const lexicon = JSON.parse(
      readFileSync(join(process.cwd(), "skills", SKILL_ID, "assets", "slop.json"), "utf8"),
    );
    for (const key of ["invisible", "typographic", "words", "phrases", "structures"]) {
      expect(Array.isArray(lexicon[key])).toBe(true);
      expect(lexicon[key].length).toBeGreaterThan(0);
    }
    expect(lexicon.words.length).toBeGreaterThan(20);
    expect(existsSync(join(process.cwd(), "skills", SKILL_ID, "assets", "templates", "voice.md"))).toBe(true);
  });

  it("ships all six local tools", () => {
    const scripts = join(process.cwd(), "skills", SKILL_ID, "assets", "scripts");
    for (const script of SCRIPTS) {
      expect(existsSync(join(scripts, script))).toBe(true);
    }
  });
});

describe("instagram-agent tools", () => {
  const scripts = join(process.cwd(), "skills", SKILL_ID, "assets", "scripts");
  const dir = mkdtempSync(join(tmpdir(), "instagram-agent-"));

  const run = (script: string, args: string[]) =>
    execFileSync("python3", [join(scripts, script), ...args], { encoding: "utf8" });

  it("hookscore ranks a concrete hook above a greeting", () => {
    const file = join(dir, "hooks.txt");
    writeFileSync(file, [
      "Nobody tells you that your first 30 reels are supposed to flop.",
      "Hey guys, today I wanted to talk about content strategy",
      "$4,200 is what one missed deadline cost me.",
      "",
    ].join("\n"));
    const out = run("hookscore.py", [file]);
    const strong = out.indexOf("STRONG");
    const weak = out.indexOf("WEAK");
    expect(strong).toBeGreaterThan(-1);
    expect(weak).toBeGreaterThan(-1);
    expect(strong).toBeLessThan(weak);
    expect(out).toContain("dealbreaker: Greeting");
  });

  it("beats times a script and flags an over-long hook", () => {
    const file = join(dir, "script.txt");
    writeFileSync(file, [
      "I lost four thousand two hundred dollars because of one single missing clause in the contract that nobody read.",
      "",
      "Here is the exact clause I now put in every contract.",
      "",
      "That one word change is worth four thousand two hundred dollars to me.",
      "",
    ].join("\n"));
    const out = run("beats.py", [file, "--target", "30"]);
    expect(out).toContain("BEAT SHEET");
    expect(out).toContain("Hook runs");
    expect(out).toContain("under target");
  });

  it("caption prints the feed window and lints the hashtag cap", () => {
    const file = join(dir, "caption.txt");
    writeFileSync(file, "Comment CONTRACT and I will send you the clause.\n\n#one #two #three #four #five #six\n");
    const out = run("caption.py", [file]);
    expect(out).toContain("WHAT THE FEED SHOWS");
    expect(out).toContain("FAIL");
    expect(out).toContain("over Instagram's cap of 5");
  });

  it("humanize and detect move a sloppy draft toward PASS", () => {
    const draft = join(dir, "draft.txt");
    const clean = join(dir, "clean.txt");
    writeFileSync(draft, [
      "Unlock the power of AI! Let's delve into this game-changing journey.",
      "",
      "It is not just about the tools, it is about the mindset. Additionally, the robust framework ensures seamless integration.",
      "",
    ].join("\n"));
    run("humanize.py", [draft, "-o", clean, "--report"]);
    const out = run("detect.py", [draft, clean]);
    expect(out).toContain("BEFORE");
    expect(out).toContain("AFTER");
    expect(out).toContain("DELTA");
    const delta = Number(out.match(/DELTA\s+([+-][\d.]+)/)?.[1]);
    expect(delta).toBeGreaterThan(0);
    expect(readFileSync(clean, "utf8")).not.toContain("delve");
    expect(readFileSync(clean, "utf8")).not.toContain("—");
  });

  it("swipe ranks by outlier multiple, not raw views", () => {
    const file = join(dir, "captured.tsv");
    writeFileSync(file, [
      "account\tfollowers\tmedian\tviews\thook",
      "@big\t2000000\t400000\t400000\tin this video i am going to show you my morning routine",
      "@small\t4000\t1000\t400000\tsteal this four line follow up it took me two years",
      "",
    ].join("\n"));
    const out = run("swipe.py", [file]);
    expect(out).toContain("400.0x");
    expect(out.indexOf("@small")).toBeLessThan(out.indexOf("@big"));
    expect(out).toContain("UNCLASSIFIED (1)");
  });
});
