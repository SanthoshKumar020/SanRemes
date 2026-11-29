import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createImageSettingsStore, DEFAULT_IMAGE_SETTINGS } from "./config.ts";

describe("createImageSettingsStore", () => {
  it("returns defaults when no file exists", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-config-"));
    expect(createImageSettingsStore(dir).read()).toEqual(DEFAULT_IMAGE_SETTINGS);
  });

  it("saves and reads back an engine override and paths", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-config-"));
    const store = createImageSettingsStore(dir);
    const saved = store.save({ engine: "fastsd-cpu", modelDir: "/data/models", sdcppPath: "/usr/bin/sd-cli", pythonPath: "python3.12" });
    expect(saved.engine).toBe("fastsd-cpu");
    expect(store.read().modelDir).toBe("/data/models");
    expect(JSON.parse(readFileSync(join(dir, "image.json"), "utf8")).sdcppPath).toBe("/usr/bin/sd-cli");
  });

  it("falls back to defaults for a corrupt file", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-config-"));
    writeFileSync(join(dir, "image.json"), "{not json");
    expect(createImageSettingsStore(dir).read()).toEqual(DEFAULT_IMAGE_SETTINGS);
  });
});
