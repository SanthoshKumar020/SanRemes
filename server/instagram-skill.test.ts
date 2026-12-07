// A reel script is written first and adapted after: no lane may block writing
// on the person supplying examples of their voice first.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const skill = readFileSync(fileURLToPath(new URL("../skills/instagram-agent/SKILL.md", import.meta.url)), "utf8");
const reel = readFileSync(fileURLToPath(new URL("../skills/instagram-agent/references/ig-reel.md", import.meta.url)), "utf8");

describe("instagram-agent voice file", () => {
  it("writes the script first in a default voice when no voice file exists", () => {
    expect(skill).toContain("write the script first in a sensible default voice");
    expect(skill).toContain("never block a script on it");
    expect(reel).toContain("write the script in a\n   sensible default voice");
    expect(reel).toContain("never block writing on it");
  });

  it("never asks for three of the person's own reels before writing", () => {
    expect(skill).not.toContain("ask for **three of their own reels**");
    expect(reel).not.toContain("ask for **three of");
    expect(skill).toContain("Offer to build the voice file from three of their own reels if they want one");
  });
});
