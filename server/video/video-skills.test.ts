import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadBundledSkills } from "../skill-library.ts";

const VIDEO_SKILL_IDS = [
  "video-shorts",
  "ffmpeg",
  "motion-graphics",
  "threejs",
  "ghost-editor",
  "reel-style",
  "video-catalog",
];

describe("video stack skill discovery", () => {
  it("discovers all seven video skills in the library", () => {
    const ids = loadBundledSkills(join(process.cwd(), "skills")).map((skill) => skill.manifest.id);
    for (const id of VIDEO_SKILL_IDS) expect(ids).toContain(id);
  });
});
