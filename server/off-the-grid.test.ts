import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { OFF_THE_GRID_ENV, offTheGridEnabled, offTheGridFromDisk } from "./off-the-grid.ts";

const scratch: string[] = [];
afterEach(() => { for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const dataDir = () => { const dir = mkdtempSync(join(tmpdir(), "sanremes-off-the-grid-")); scratch.push(dir); return dir; };
const writeConfig = (dir: string, value: unknown) => writeFileSync(join(dir, "config.json"), typeof value === "string" ? value : JSON.stringify(value));

describe("offTheGridEnabled", () => {
  it("is off with no switch and no environment variable", () => {
    expect(offTheGridEnabled(undefined, {})).toBe(false);
    expect(offTheGridEnabled({ offTheGrid: false }, {})).toBe(false);
  });

  it("is on from the switch, or from the environment", () => {
    expect(offTheGridEnabled({ offTheGrid: true }, {})).toBe(true);
    expect(offTheGridEnabled(undefined, { [OFF_THE_GRID_ENV]: "1" })).toBe(true);
    expect(offTheGridEnabled({ offTheGrid: false }, { [OFF_THE_GRID_ENV]: "1" })).toBe(true);
  });
});

describe("offTheGridFromDisk", () => {
  it("reads the switch from the config file on disk", () => {
    const dir = dataDir();
    expect(offTheGridFromDisk(dir, {})).toBe(false);
    writeConfig(dir, { features: { offTheGrid: true } });
    expect(offTheGridFromDisk(dir, {})).toBe(true);
    writeConfig(dir, { features: { offTheGrid: false } });
    expect(offTheGridFromDisk(dir, {})).toBe(false);
  });

  it("reads as off for a missing or invalid file, and never throws", () => {
    const dir = dataDir();
    expect(offTheGridFromDisk(dir, {})).toBe(false);
    writeConfig(dir, "{not json");
    expect(offTheGridFromDisk(dir, {})).toBe(false);
    writeConfig(dir, { features: "not an object" });
    expect(offTheGridFromDisk(dir, {})).toBe(false);
  });

  it("is on from the environment even with no config file", () => {
    expect(offTheGridFromDisk(dataDir(), { [OFF_THE_GRID_ENV]: "1" })).toBe(true);
  });
});
