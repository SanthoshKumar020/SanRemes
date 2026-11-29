import { describe, expect, it } from "vitest";

import { ARTIFACT_TEMPLATES, CRAFT_KINDS, CREATE_KINDS, craftStarterPrompt, createKindTakesTitle, starterPrompt } from "./clarity-create";

describe("starterPrompt", () => {
  it("asks the bot to generate an image from the description", () => {
    expect(starterPrompt({ kind: "image", title: "", prompt: "a red kite over the sea" })).toBe(
      "Generate an image: a red kite over the sea",
    );
  });

  it("asks the bot to make a video from the sentences", () => {
    expect(starterPrompt({ kind: "video", title: "", prompt: "The kettle boils. Tea is poured." })).toBe(
      "Make a video: The kettle boils. Tea is poured.",
    );
  });

  it("titles documents, spreadsheets and whiteboards", () => {
    expect(starterPrompt({ kind: "document", title: "Launch notes", prompt: "three bullets" })).toBe(
      'Write a document titled "Launch notes". three bullets',
    );
    expect(starterPrompt({ kind: "spreadsheet", title: "Budget", prompt: "" })).toBe(
      'Make a spreadsheet titled "Budget".',
    );
    expect(starterPrompt({ kind: "whiteboard", title: "Ideas", prompt: "notes first" })).toBe(
      'Start a whiteboard titled "Ideas". notes first',
    );
  });

  it("uses the artifact template the person picked", () => {
    const slides = ARTIFACT_TEMPLATES.find((entry) => entry.id === "slides")!;
    expect(starterPrompt({ kind: "document", title: "Quarter review", prompt: "wins first", template: slides })).toBe(
      'Make a presentation titled "Quarter review". wins first',
    );
    const pricing = ARTIFACT_TEMPLATES.find((entry) => entry.id === "design-pricing")!;
    expect(starterPrompt({ kind: "document", title: "Acme", prompt: "", template: pricing })).toBe(
      'Design a pricing page titled "Acme".',
    );
  });

  it("covers the five create kinds and the four craft entries", () => {
    expect(CREATE_KINDS).toEqual(["image", "video", "document", "spreadsheet", "whiteboard"]);
    expect(CRAFT_KINDS).toEqual(["art", "film", "photo", "effects"]);
    expect(createKindTakesTitle("image")).toBe(false);
    expect(createKindTakesTitle("video")).toBe(false);
    expect(createKindTakesTitle("document")).toBe(true);
    expect(createKindTakesTitle("spreadsheet")).toBe(true);
    expect(createKindTakesTitle("whiteboard")).toBe(true);
  });

  it("lists only the templates that exist in server/artifacts/templates.ts", () => {
    expect(ARTIFACT_TEMPLATES.map((entry) => entry.id)).toEqual([
      "doc",
      "slides",
      "design-hero",
      "design-pricing",
      "design-portfolio",
      "design-dashboard",
      "design-signup",
    ]);
  });
});

describe("craftStarterPrompt", () => {
  it("frames each craft entry as the capability it drives", () => {
    expect(craftStarterPrompt("art", "Maya in a yellow coat")).toContain("same character, wardrobe and setting");
    expect(craftStarterPrompt("film", "clip one, then clip two")).toContain("video timeline");
    expect(craftStarterPrompt("photo", "warmer, less contrast")).toContain("Edit the image in this chat");
    expect(craftStarterPrompt("effects", "slide in from the left")).toContain("keyframes");
  });
});
