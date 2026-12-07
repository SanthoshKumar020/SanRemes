import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  HYPERFRAMES_ID,
  buildRenderArgs,
  compositionHtml,
  createHyperframesMotionProvider,
  hyperframesStatus,
  nodeVersionOk,
  resolveHyperframesCli,
} from "./motion-hyperframes.ts";

describe("resolveHyperframesCli", () => {
  it("prefers the explicit env path over PATH", () => {
    expect(resolveHyperframesCli({ SANREMES_HYPERFRAMES_CLI: "/opt/hyperframes/bin/hyperframes" })).toBe(
      "/opt/hyperframes/bin/hyperframes",
    );
  });

  it("falls back to the hyperframes command on PATH", () => {
    expect(resolveHyperframesCli({})).toBe("hyperframes");
  });

  it("uses a bundled binary staged under the resources path", () => {
    const resources = mkdtempSync(join(tmpdir(), "sanremes-resources-"));
    try {
      const dir = join(resources, "hyperframes");
      mkdirSync(dir, { recursive: true });
      const bundled = join(dir, "hyperframes");
      writeFileSync(bundled, "#!/bin/sh\n");
      expect(resolveHyperframesCli({ SANREMES_RESOURCES_PATH: resources })).toBe(bundled);
      expect(resolveHyperframesCli({ SANREMES_RESOURCES_PATH: join(tmpdir(), "no-such-resources") })).toBe("hyperframes");
    } finally {
      rmSync(resources, { recursive: true, force: true });
    }
  });
});

describe("nodeVersionOk", () => {
  it("accepts Node 22 and newer, refuses older", () => {
    expect(nodeVersionOk("22.0.0")).toBe(true);
    expect(nodeVersionOk("24.22.1")).toBe(true);
    expect(nodeVersionOk("20.19.0")).toBe(false);
    expect(nodeVersionOk("not-a-version")).toBe(false);
  });
});

describe("hyperframesStatus", () => {
  it("reports available when the CLI answers --version", () => {
    const status = hyperframesStatus("hyperframes", () => ({ status: 0, stdout: "hyperframes 1.0.0\n" }));
    expect(status).toEqual({ available: true, reason: "" });
  });

  it("reports missing in plain words when the CLI is absent", () => {
    const status = hyperframesStatus("hyperframes", () => ({ status: null, stdout: "" }));
    expect(status.available).toBe(false);
    expect(status.reason).toContain("HyperFrames is not installed");
  });
});

describe("buildRenderArgs", () => {
  it("renders a project directory to the named mp4", () => {
    expect(buildRenderArgs("/tmp/proj", "/tmp/out.mp4")).toEqual(["render", "/tmp/proj", "-o", "/tmp/out.mp4"]);
  });
});

describe("compositionHtml", () => {
  it("puts each scene on its own card and escapes prompt text", () => {
    const html = compositionHtml(["Hello world.", "Goodbye <script> & friends."]);
    expect(html).toContain("Hello world.");
    expect(html).toContain("Goodbye &lt;script&gt; &amp; friends.");
    expect(html).not.toContain("<script>");
    expect(html).toContain("1280px");
    expect(html).toContain("720px");
  });
});

describe("createHyperframesMotionProvider", () => {
  it("has the hyperframes id and refuses an empty prompt before any check", async () => {
    const provider = createHyperframesMotionProvider({ outDir: "/tmp/out", cliCommand: "definitely-not-a-real-command" });
    expect(provider.id).toBe(HYPERFRAMES_ID);
    expect(await provider.generate("   ")).toEqual({ ok: false, reason: "Say what the video should show." });
  });

  it("refuses in plain words when the CLI is missing", async () => {
    const provider = createHyperframesMotionProvider({ outDir: "/tmp/out", cliCommand: "definitely-not-a-real-command" });
    const result = await provider.generate("A cat explains databases.");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("HyperFrames is not installed");
  });
});
