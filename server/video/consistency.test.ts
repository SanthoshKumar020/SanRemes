import { describe, expect, it } from "vitest";

import { MAX_PROMPT_CHARS } from "../image/image.ts";
import {
  CONSISTENCY_MAX_PROMPT_CHARS,
  buildCharacterIdentityBlock,
  buildClipPrompt,
  buildLocationLockBlock,
  buildNegativePrompt,
  buildReferenceRoles,
  buildStyleBlock,
  continuityChecklist,
  extractAuditFrameArgs,
  planSceneShots,
  type CharacterIdentityKit,
  type LocationLock,
  type SeriesStyle,
} from "./consistency.ts";

const kit: CharacterIdentityKit = {
  name: "Anbu",
  appearance: "young Tamil man, short black hair, round face",
  wardrobe: "white shirt, dark trousers",
  signatureProp: "brass tea tumbler",
};

const location: LocationLock = {
  name: "Kaka tea kadai",
  description: "small roadside tea stall, wooden bench, hanging bulbs",
  keyProps: ["brass kettle", "glass jars"],
};

const style: SeriesStyle = {
  style: "warm 2D anime, soft cel shading",
  lighting: "golden evening light from the left",
};

describe("buildCharacterIdentityBlock", () => {
  it("keeps the fixed description verbatim and includes wardrobe and prop", () => {
    const block = buildCharacterIdentityBlock(kit);
    expect(block).toContain("CHARACTER Anbu (same in every shot): young Tamil man, short black hair, round face");
    expect(block).toContain("Wearing: white shirt, dark trousers.");
    expect(block).toContain("Signature prop: brass tea tumbler.");
  });

  it("omits the prop line when there is no signature prop", () => {
    expect(buildCharacterIdentityBlock({ ...kit, signatureProp: undefined })).not.toContain("Signature prop");
  });

  it("refuses an empty name, appearance, or wardrobe", () => {
    expect(() => buildCharacterIdentityBlock({ ...kit, name: "  " })).toThrow(TypeError);
    expect(() => buildCharacterIdentityBlock({ ...kit, appearance: "" })).toThrow(TypeError);
    expect(() => buildCharacterIdentityBlock({ ...kit, wardrobe: "" })).toThrow(TypeError);
  });
});

describe("buildLocationLockBlock", () => {
  it("names the location and lists its key props", () => {
    expect(buildLocationLockBlock(location)).toBe(
      "LOCATION Kaka tea kadai: small roadside tea stall, wooden bench, hanging bulbs. Key props: brass kettle, glass jars.",
    );
  });

  it("works without key props", () => {
    expect(buildLocationLockBlock({ name: "Park", description: "empty bench" })).toBe("LOCATION Park: empty bench.");
  });
});

describe("buildStyleBlock", () => {
  it("locks style and lighting verbatim", () => {
    expect(buildStyleBlock(style)).toBe(
      "STYLE (identical in every shot): warm 2D anime, soft cel shading Lighting: golden evening light from the left.",
    );
  });
});

describe("buildReferenceRoles", () => {
  it("gives each reference image exactly one job", () => {
    expect(
      buildReferenceRoles([
        { label: "kit front", provides: "character face and hair" },
        { label: "kadai plate", provides: "location and lighting" },
      ]),
    ).toBe(
      "Image 1 (kit front) provides character face and hair only. Image 2 (kadai plate) provides location and lighting only.",
    );
  });

  it("refuses more than 7 references", () => {
    const refs = Array.from({ length: 8 }, (_, i) => ({ label: `ref ${i}`, provides: "face" }));
    expect(() => buildReferenceRoles(refs)).toThrow(RangeError);
  });
});

describe("buildNegativePrompt", () => {
  it("returns the short standard list and dedupes extras", () => {
    const negative = buildNegativePrompt(["blurry", "extra arms"]);
    expect(negative).toContain("distorted hands");
    expect(negative).toContain("extra arms");
    expect(negative.split(", ").filter((p) => p === "blurry")).toHaveLength(1);
  });
});

describe("buildClipPrompt", () => {
  const shot = {
    index: 2,
    camera: "medium" as const,
    action: "Anbu pours tea from the kettle",
    characters: [{ character: "Anbu", pose: "standing behind the counter", position: "centre frame", depth: "midground" as const }],
    durationSeconds: 10,
  };

  it("assembles Subject + Action + Scene + Camera + Style with locked blocks verbatim", () => {
    const { prompt, negativePrompt } = buildClipPrompt({ kits: [kit], location, style, shot });
    expect(prompt).toContain("CHARACTER Anbu (same in every shot)");
    expect(prompt).toContain("LOCATION Kaka tea kadai:");
    expect(prompt).toContain("STYLE (identical in every shot):");
    expect(prompt).toContain("Action: Anbu pours tea from the kettle.");
    expect(prompt).toContain("Camera: medium shot.");
    expect(prompt).toContain("Anbu standing behind the counter in the centre frame, midground");
    expect(negativePrompt).toContain("distorted hands");
    expect(prompt.length).toBeLessThanOrEqual(MAX_PROMPT_CHARS);
  });

  it("adds a pose-continuity sentence from the previous shot's end pose", () => {
    const { prompt } = buildClipPrompt({
      kits: [kit],
      location,
      style,
      shot,
      previousEndPose: "Anbu arms already raised holding the kettle",
    });
    expect(prompt).toContain("Continuity: Anbu arms already raised holding the kettle, continuing from the previous shot's final frame; do not reset the pose.");
  });

  it("refuses duplicate characters, empty actions, and prompts over the image cap", () => {
    expect(() => buildClipPrompt({ kits: [kit, kit], location, style, shot })).toThrow(TypeError);
    expect(() => buildClipPrompt({ kits: [kit], location, style, shot: { ...shot, action: " " } })).toThrow(TypeError);
    const huge = { ...kit, appearance: "x".repeat(2500) };
    expect(() => buildClipPrompt({ kits: [huge], location, style, shot })).toThrow(RangeError);
  });

  it("keeps the prompt cap in step with the image pipeline", () => {
    expect(CONSISTENCY_MAX_PROMPT_CHARS).toBe(MAX_PROMPT_CHARS);
  });
});

describe("planSceneShots", () => {
  it("assigns cameras in rotation and records each shot's end pose for chaining", () => {
    const { shots, warnings } = planSceneShots(location, [
      { action: "Anbu opens the stall", characters: [{ character: "Anbu", pose: "lifting the shutter", position: "centre frame", depth: "midground" }] },
      { action: "Anbu pours tea", characters: [{ character: "Anbu", pose: "pouring from the kettle", position: "centre frame", depth: "midground" }] },
      { action: "A customer sips", characters: [{ character: "Anbu", pose: "watching", position: "left third", depth: "background" }] },
    ]);
    expect(shots.map((s) => s.camera)).toEqual(["wide", "medium", "close-up"]);
    expect(shots[0].endPose).toBe("Anbu lifting the shutter");
    expect(shots[0].durationSeconds).toBe(10);
    expect(warnings).toEqual([]);
  });

  it("warns on long clips, over-long dialogue, and characters appearing mid-scene", () => {
    const { warnings } = planSceneShots(location, [
      { action: "Anbu talks", characters: [{ character: "Anbu", pose: "standing", position: "centre frame", depth: "midground" }], durationSeconds: 15, dialogueWords: 40 },
      { action: "Meena arrives", characters: [{ character: "Meena", pose: "walking in", position: "right third", depth: "foreground" }] },
    ]);
    expect(warnings).toHaveLength(3);
    expect(warnings[0]).toContain("15s");
    expect(warnings[1]).toContain("40 dialogue words");
    expect(warnings[2]).toContain("Meena first appears in shot 2");
  });

  it("refuses empty beats, empty shots, and a character placed twice in one shot", () => {
    expect(() => planSceneShots(location, [])).toThrow(TypeError);
    expect(() => planSceneShots(location, [{ action: "x", characters: [] }])).toThrow(TypeError);
    const twice = { character: "Anbu", pose: "standing", position: "left", depth: "midground" as const };
    expect(() => planSceneShots(location, [{ action: "x", characters: [twice, twice] }])).toThrow(TypeError);
  });
});

describe("continuityChecklist", () => {
  it("covers face, hair, wardrobe, prop, location, lighting, and seams", () => {
    const items = continuityChecklist([kit], location, 3);
    const ids = items.map((i) => i.id);
    expect(ids).toContain("face-Anbu");
    expect(ids).toContain("hair-Anbu");
    expect(ids).toContain("wardrobe-Anbu");
    expect(ids).toContain("prop-Anbu");
    expect(ids).toContain("location");
    expect(ids).toContain("lighting");
    expect(ids).toContain("pose-seam");
    expect(ids).toContain("colour-seam");
    expect(ids).toContain("dialogue-cut");
  });

  it("drops seam checks for a single shot and refuses zero shots", () => {
    const ids = continuityChecklist([kit], location, 1).map((i) => i.id);
    expect(ids).not.toContain("pose-seam");
    expect(() => continuityChecklist([kit], location, 0)).toThrow(RangeError);
  });
});

describe("extractAuditFrameArgs", () => {
  it("pulls frame 15 without re-encoding", () => {
    const args = extractAuditFrameArgs("clip.mp4", "frame15.png");
    expect(args).toContain("select=eq(n\\,15)");
    expect(args).toContain("-vframes");
    expect(args).toContain("1");
    expect(args).not.toContain("libx264");
  });

  it("refuses empty paths", () => {
    expect(() => extractAuditFrameArgs("", "f.png")).toThrow(TypeError);
    expect(() => extractAuditFrameArgs("c.mp4", " ")).toThrow(TypeError);
  });
});
