import { existsSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  SMOLVLM2_BYTES,
  SMOLVLM2_FILE,
  buildRunnerArgs,
  clampMaxTokens,
  describeImage,
  downloadModel,
  parseRunnerOutput,
  resolveModelDir,
  resolveModelPath,
  smolVlm2Status,
} from "./smolvlm2.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-smolvlm2-"));
  dirs.push(dir);
  return dir;
}

function modelFile(dir: string, bytes: number): string {
  const path = join(dir, SMOLVLM2_FILE);
  writeFileSync(path, "");
  truncateSync(path, bytes);
  return path;
}

describe("clampMaxTokens", () => {
  it("defaults, floors at one and caps at 512", () => {
    expect(clampMaxTokens(undefined)).toBe(128);
    expect(clampMaxTokens(Number.NaN)).toBe(128);
    expect(clampMaxTokens(0)).toBe(1);
    expect(clampMaxTokens(64)).toBe(64);
    expect(clampMaxTokens(600)).toBe(512);
  });
});

describe("buildRunnerArgs", () => {
  it("builds the runner argv in order with the token cap", () => {
    expect(buildRunnerArgs("/r/run.py", "/m/model.litertlm", "/i/pic.jpg", "What is this?", 64)).toEqual([
      "/r/run.py", "--model", "/m/model.litertlm", "--image", "/i/pic.jpg",
      "--prompt", "What is this?", "--max-tokens", "64",
    ]);
    expect(buildRunnerArgs("/r/run.py", "/m/model.litertlm", "/i/pic.jpg", "What is this?")).toContain("128");
  });

  it("truncates a very long prompt", () => {
    const args = buildRunnerArgs("/r/run.py", "/m/model.litertlm", "/i/pic.jpg", "x".repeat(5000));
    expect(args[args.indexOf("--prompt") + 1]!.length).toBe(2000);
  });
});

describe("parseRunnerOutput", () => {
  it("reads the answer text and trims it", () => {
    expect(parseRunnerOutput("{\"ok\": true, \"text\": \"  A cat. \"}\n")).toEqual({ ok: true, text: "A cat." });
  });

  it("turns a runner error into a plain-words refusal", () => {
    expect(parseRunnerOutput("{\"ok\": false, \"error\": \"Model file not found.\"}")).toEqual({
      ok: false,
      reason: "Local vision could not describe the picture: Model file not found.",
    });
  });

  it("refuses output it cannot read", () => {
    expect(parseRunnerOutput("not json")).toEqual({ ok: false, reason: "Local vision gave an answer that could not be read." });
    expect(parseRunnerOutput("")).toEqual({ ok: false, reason: "Local vision gave an answer that could not be read." });
    expect(parseRunnerOutput("{\"ok\": true, \"text\": \"   \"}")).toEqual({ ok: false, reason: "Local vision gave an answer that could not be read." });
  });
});

describe("resolveModelDir", () => {
  it("prefers the explicit dir, then the env var", () => {
    expect(resolveModelDir({ modelDir: "/explicit" })).toBe("/explicit");
    expect(resolveModelDir({ env: { SANREMES_SMOLVLM2_DIR: "/from-env" } })).toBe("/from-env");
    expect(resolveModelPath({ modelDir: "/explicit" })).toBe(join("/explicit", SMOLVLM2_FILE));
  });
});

describe("smolVlm2Status", () => {
  it("reports the model as not downloaded when the file is missing", () => {
    const dir = tempDir();
    const status = smolVlm2Status({ modelDir: dir });
    expect(status.available).toBe(false);
    expect(status.python).toBeNull();
    expect(status.modelPath).toBe(join(dir, SMOLVLM2_FILE));
    expect(status.reason).toContain("not been downloaded");
  });

  it("reports an incomplete file when the size is wrong", () => {
    const dir = tempDir();
    modelFile(dir, 100);
    expect(smolVlm2Status({ modelDir: dir }).reason).toContain("incomplete");
  });

  it("reports a missing runtime when no python can import litert_lm", () => {
    const dir = tempDir();
    modelFile(dir, SMOLVLM2_BYTES);
    const status = smolVlm2Status({ modelDir: dir, python: process.execPath });
    expect(status.available).toBe(false);
    expect(status.python).toBeNull();
    expect(status.reason).toContain("litert-lm");
  });
});

describe("describeImage", () => {
  it("refuses a missing picture and an empty prompt without spawning anything", async () => {
    const dir = tempDir();
    await expect(describeImage(join(dir, "nope.jpg"), "What is this?", { modelDir: dir })).resolves.toEqual({
      ok: false, reason: "That picture could not be found.",
    });
    const image = join(dir, "pic.jpg");
    writeFileSync(image, "fake");
    await expect(describeImage(image, "   ", { modelDir: dir })).resolves.toEqual({
      ok: false, reason: "Say what to ask about the picture.",
    });
  });

  it("refuses when the model is not downloaded", async () => {
    const dir = tempDir();
    const image = join(dir, "pic.jpg");
    writeFileSync(image, "fake");
    const result = await describeImage(image, "What is this?", { modelDir: dir });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("not been downloaded");
  });

  it("refuses when no python can import litert_lm", async () => {
    const dir = tempDir();
    modelFile(dir, SMOLVLM2_BYTES);
    const image = join(dir, "pic.jpg");
    writeFileSync(image, "fake");
    const result = await describeImage(image, "What is this?", { modelDir: dir, python: process.execPath });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("litert-lm");
  });
});

describe("downloadModel", () => {
  it("refuses when the file host cannot be reached", async () => {
    const dir = tempDir();
    const result = await downloadModel({
      modelDir: dir,
      fetchImpl: (() => Promise.reject(new Error("network down"))) as typeof fetch,
    });
    expect(result).toEqual({ ok: false, reason: "The SmolVLM2 model could not be downloaded: network down" });
    expect(existsSync(join(dir, SMOLVLM2_FILE))).toBe(false);
  });

  it("discards a download that does not match the expected file", async () => {
    const dir = tempDir();
    const result = await downloadModel({
      modelDir: dir,
      fetchImpl: (() => Promise.resolve(new Response("too small"))) as typeof fetch,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("did not match");
    expect(existsSync(join(dir, SMOLVLM2_FILE))).toBe(false);
    expect(existsSync(join(dir, `${SMOLVLM2_FILE}.download`))).toBe(false);
  });
});
