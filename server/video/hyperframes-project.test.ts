import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildHyperframesProject, writeHyperframesProject } from "./hyperframes-project.ts";

const NOW = () => 1700000000000;

describe("buildHyperframesProject title cards", () => {
  it("builds one card per line with the duration and render args", () => {
    const spec = buildHyperframesProject({ kind: "title-cards", lines: ["First scene.", "Second scene."] }, NOW);
    expect(spec.width).toBe(1280);
    expect(spec.height).toBe(720);
    expect(spec.durationSeconds).toBe(6);
    expect(spec.outFileName).toBe("hyperframes-title-cards-1700000000000.mp4");
    expect(spec.renderArgs("/tmp/proj", "/tmp/out.mp4")).toEqual(["render", "/tmp/proj", "-o", "/tmp/out.mp4"]);
    const html = spec.files[0].contents;
    expect(html).toContain("First scene.");
    expect(html).toContain("Second scene.");
    expect(html).not.toContain("<script>");
  });

  it("escapes prompt text so it cannot break the page", () => {
    const spec = buildHyperframesProject({ kind: "title-cards", lines: ["A <b>bold</b> claim & more."] }, NOW);
    expect(spec.files[0].contents).toContain("A &lt;b&gt;bold&lt;/b&gt; claim &amp; more.");
  });

  it("renders vertical 1080x1920 for reels", () => {
    const spec = buildHyperframesProject({ kind: "title-cards", lines: ["One scene."], orientation: "vertical" }, NOW);
    expect(spec.width).toBe(1080);
    expect(spec.height).toBe(1920);
    expect(spec.files[0].contents).toContain("1080px");
    expect(spec.files[0].contents).toContain("1920px");
  });

  it("refuses an empty brief and a scene that cannot fit its card", () => {
    expect(() => buildHyperframesProject({ kind: "title-cards", lines: ["   "] }, NOW)).toThrow("Say what the video should show.");
    expect(() => buildHyperframesProject({ kind: "title-cards", lines: ["x".repeat(121)] }, NOW)).toThrow("120 characters");
    expect(() => buildHyperframesProject({ kind: "title-cards", lines: Array.from({ length: 9 }, (_, i) => `Scene ${i}.`) }, NOW)).toThrow("At most 8 scenes");
  });
});

describe("buildHyperframesProject kinetic captions", () => {
  it("times each caption to its window and staggers its words", () => {
    const spec = buildHyperframesProject({
      kind: "kinetic-captions",
      captions: [
        { text: "Hello world", startSeconds: 0, endSeconds: 2 },
        { text: "Goodbye", startSeconds: 2, endSeconds: 4 },
      ],
    }, NOW);
    expect(spec.durationSeconds).toBe(4);
    const html = spec.files[0].contents;
    expect(html).toContain(">Hello</span>");
    expect(html).toContain(">world</span>");    expect(html).toContain("animation-delay: 0.00s");
    expect(html).toContain("animation-delay: 0.08s");
    expect(html).toContain("animation-delay: 2.00s");
  });

  it("refuses captions with no words or a backwards window", () => {
    expect(() => buildHyperframesProject({ kind: "kinetic-captions", captions: [] }, NOW)).toThrow("at least one captioned line");
    expect(() => buildHyperframesProject({ kind: "kinetic-captions", captions: [{ text: "Hi", startSeconds: 2, endSeconds: 1 }] }, NOW)).toThrow("must end after it starts");
  });
});

describe("buildHyperframesProject explainer", () => {
  it("puts the title on the first card and the scenes after it", () => {
    const spec = buildHyperframesProject({ kind: "explainer", title: "Why it matters", lines: ["The problem.", "The fix."] }, NOW);
    expect(spec.durationSeconds).toBe(6);
    const html = spec.files[0].contents;
    expect(html).toContain("Why it matters");
    expect(html).toContain("The problem.");
    expect(html).toContain("The fix.");
  });
});

describe("buildHyperframesProject slideshow", () => {
  it("shows each image in its own window with its caption", () => {
    const spec = buildHyperframesProject({
      kind: "slideshow",
      slides: [
        { image: "shot-1.jpg", caption: "The shop.", seconds: 2 },
        { image: "shot-2.jpg", seconds: 4 },
      ],
    }, NOW);
    expect(spec.durationSeconds).toBe(6);
    const html = spec.files[0].contents;
    expect(html).toContain('src="shot-1.jpg"');
    expect(html).toContain('src="shot-2.jpg"');
    expect(html).toContain("The shop.");
  });

  it("refuses a slideshow with no images", () => {
    expect(() => buildHyperframesProject({ kind: "slideshow", slides: [] }, NOW)).toThrow("at least one image");
  });
});

describe("writeHyperframesProject", () => {
  it("writes the spec files into the project directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-hyperframes-project-"));
    try {
      const spec = buildHyperframesProject({ kind: "title-cards", lines: ["One scene."] }, NOW);
      expect(writeHyperframesProject(dir, spec)).toBe(dir);
      expect(readFileSync(join(dir, "index.html"), "utf8")).toContain("One scene.");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
