import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills, parseSkillManifest, selectBundledSkills } from "../server/skill-library.ts";
import { offersSkillCommand } from "../shared/skill-command.ts";

const BLENDER_STUDIO_SKILLS = [
  "blender-turntable",
  "blender-slow-zoom",
  "blender-dolly-rotate",
  "blender-crane-shot",
  "blender-dynamic-loop",
  "blender-perfect-loop",
  "blender-product-polish",
  "blender-threejs-export",
  "blender-polyhaven-hdri",
  "blender-polyhaven-material",
  "blender-polyhaven-scene",
  "blender-polyhaven-studio",
  "blender-polyhaven-texture",
  "blender-toolkit",
  "blender-character-rigging",
  "blender-facial-shapekeys",
  "blender-clothing",
  "blender-hair-grooming",
  "blender-simulation",
  "blender-weather-fx",
  "blender-asset-qa",
  "blender-video-editing",
  "blender-geometry-nodes",
  "blender-retopology-uv",
  "blender-animation",
  "blender-texture-baking",
];

const POLYHAVEN_SKILLS = BLENDER_STUDIO_SKILLS.filter((id) => id.startsWith("blender-polyhaven-"));

describe("blender studio skills", () => {
  it("has exactly the curated set, each with a valid manifest matching its folder", () => {
    for (const id of BLENDER_STUDIO_SKILLS) {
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
      const frontmatter = readFileSync(join(directory, "SKILL.md"), "utf8");
      expect(frontmatter).toContain(`---\nname: ${id}`);
      expect(frontmatter).toContain(`description: "${manifest.description}"`);
    }
  });

  it("is discovered as bundled skills with frontmatter", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    for (const id of BLENDER_STUDIO_SKILLS) {
      const found = skills.find((skill) => skill.manifest.id === id);
      expect(found).toBeDefined();
      expect(found?.instructions).toContain(`---\nname: ${id}`);
    }
  });

  it("offers each one as a slash command without shadowing a built-in", () => {
    for (const id of BLENDER_STUDIO_SKILLS) expect(offersSkillCommand(id)).toBe(true);
  });

  it("mounts the right skill on its own phrasing", () => {
    const skills = loadBundledSkills(join(process.cwd(), "skills"));
    const ids = (text: string) => selectBundledSkills(text, [], skills).map((skill) => skill.manifest.id);
    expect(ids("make a turntable of this product")).toContain("blender-turntable");
    expect(ids("slow zoom push in on the logo")).toContain("blender-slow-zoom");
    expect(ids("dolly rotate around the hero object")).toContain("blender-dolly-rotate");
    expect(ids("crane shot rising over the scene")).toContain("blender-crane-shot");
    expect(ids("dynamic loop with a moving subject")).toContain("blender-dynamic-loop");
    expect(ids("check this is a perfect loop")).toContain("blender-perfect-loop");
    expect(ids("export GLB and build a Three.js viewer")).toContain("blender-threejs-export");
    expect(ids("light the scene with a Poly Haven HDRI")).toContain("blender-polyhaven-hdri");
    expect(ids("swap material for a Poly Haven material")).toContain("blender-polyhaven-material");
    expect(ids("build a scene from Poly Haven models")).toContain("blender-polyhaven-scene");
    expect(ids("set up a product studio")).toContain("blender-polyhaven-studio");
    expect(ids("apply texture with correct UV mapping")).toContain("blender-polyhaven-texture");
    expect(ids("connect Blender over MCP")).toContain("blender-toolkit");
    expect(ids("rig a character in Blender with Rigify")).toContain("blender-character-rigging");
    expect(ids("build facial shape keys with ARKit blendshapes")).toContain("blender-facial-shapekeys");
    expect(ids("make game clothing for this character")).toContain("blender-clothing");
    expect(ids("groom hair in Blender with hair curves")).toContain("blender-hair-grooming");
    expect(ids("run a rigid body simulation of falling crates")).toContain("blender-simulation");
    expect(ids("add rain to the scene with wet street puddles")).toContain("blender-weather-fx");
    expect(ids("run asset QA on this Blender mesh")).toContain("blender-asset-qa");
    expect(ids("cut video in Blender with the Video Sequencer")).toContain("blender-video-editing");
    expect(ids("scatter objects in Blender with Geometry Nodes")).toContain("blender-geometry-nodes");
    expect(ids("retopo this mesh and fix its UV unwrap")).toContain("blender-retopology-uv");
    expect(ids("bake animation to the game rig with root motion")).toContain("blender-animation");
    expect(ids("bake normal map from the high poly mesh")).toContain("blender-texture-baking");
  });

  it("drives Blender through its MCP commands, never a paid generation service", () => {
    for (const id of BLENDER_STUDIO_SKILLS) {
      const text = readFileSync(join(process.cwd(), "skills", id, "SKILL.md"), "utf8");
      expect(text).toContain("execute_code");
      expect(text.toLowerCase()).not.toContain("meshy");
      expect(text.toLowerCase()).not.toContain("tripo");
      expect(text.toLowerCase()).not.toContain("hunyuan");
    }
    const toolkit = readFileSync(join(process.cwd(), "skills", "blender-toolkit", "SKILL.md"), "utf8");
    expect(toolkit).toContain("9876");
    expect(toolkit).toContain("ping");
  });

  it("credits Poly Haven in every Poly Haven skill", () => {
    for (const id of POLYHAVEN_SKILLS) {
      const text = readFileSync(join(process.cwd(), "skills", id, "SKILL.md"), "utf8");
      expect(text).toContain("Poly Haven");
    }
  });

  it("ships a real threejs-export script and the skill points at it", () => {
    const script = join(process.cwd(), "skills", "blender-threejs-export", "scripts", "blender-threejs-export.mjs");
    expect(existsSync(script)).toBe(true);
    const skill = readFileSync(join(process.cwd(), "skills", "blender-threejs-export", "SKILL.md"), "utf8");
    expect(skill).toContain("scripts/blender-threejs-export.mjs");
    expect(skill).toContain("export_scene");
    const scriptText = readFileSync(script, "utf8");
    expect(scriptText).toContain("OrbitControls");
    expect(scriptText).toContain("autoRotate");
    expect(scriptText).toContain("GLTFLoader");
  });
});
