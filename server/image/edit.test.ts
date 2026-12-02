import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { buildEditArgs, buildRustEditArgs, defaultEditedName, defaultEditRustRunnerPath, editImageFile, editStatus, normalizeEditOps, outputFormatNeedsPython, resolveEditFile, rustRunnerAvailable, type EditOp } from "./edit.ts";
import { removeTempDir } from "../testing/cleanup.ts";

const scratch: string[] = [];
afterEach(async () => {
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

function fixtureDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-image-edit-"));
  scratch.push(dir);
  return dir;
}

function writeFixture(dir: string, name = "source.png"): string {
  const file = join(dir, name);
  execFileSync("python3", ["-c", [
    "from PIL import Image",
    "img = Image.new('RGB', (64, 48))",
    "px = img.load()",
    "for y in range(48):",
    "    for x in range(64):",
    "        px[x, y] = (200, 30, 30) if x < 32 else (30, 30, 200)",
    "img.save(r'" + file + "')",
  ].join("\n")], { encoding: "utf8" });
  return file;
}

function probeImage(file: string): { width: number; height: number; mode: string; pixel: [number, number, number] } {
  const out = execFileSync("python3", ["-c", [
    "import json",
    "from PIL import Image",
    "img = Image.open(r'" + file + "')",
    "print(json.dumps({'width': img.width, 'height': img.height, 'mode': img.mode,",
    "  'pixel': list(img.convert('RGB').getpixel((0, 0)))}))",
  ].join("\n")], { encoding: "utf8" });
  return JSON.parse(out) as { width: number; height: number; mode: string; pixel: [number, number, number] };
}

describe("normalizeEditOps", () => {
  it("refuses an empty list and more than twenty steps", () => {
    expect(normalizeEditOps([]).ok).toBe(false);
    expect(normalizeEditOps("crop").ok).toBe(false);
    expect(normalizeEditOps(Array.from({ length: 21 }, () => ({ op: "grayscale" }))).ok).toBe(false);
  });

  it("refuses an unknown step", () => {
    const result = normalizeEditOps([{ op: "liquify" }]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("Unknown edit step");
  });

  it("refuses a crop with a zero side and a resize past the cap", () => {
    expect(normalizeEditOps([{ op: "crop", x: 0, y: 0, width: 0, height: 10 }]).ok).toBe(false);
    expect(normalizeEditOps([{ op: "resize", width: 5000, height: 10 }]).ok).toBe(false);
    expect(normalizeEditOps([{ op: "resize", scale: 0 }]).ok).toBe(false);
  });

  it("refuses an unknown filter and an adjust with no key", () => {
    expect(normalizeEditOps([{ op: "filter", name: "lomo" }]).ok).toBe(false);
    expect(normalizeEditOps([{ op: "adjust" }]).ok).toBe(false);
    expect(normalizeEditOps([{ op: "flip", direction: "diagonal" }]).ok).toBe(false);
  });

  it("clamps an adjust factor into range and keeps a valid list", () => {
    const result = normalizeEditOps([
      { op: "crop", x: 0, y: 0, width: 32, height: 24 },
      { op: "adjust", brightness: 9, saturation: 1.2 },
      { op: "filter", name: "warm" },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ops).toHaveLength(3);
      const adjust = result.ops[1];
      if (adjust.op === "adjust") expect(adjust.brightness).toBe(3);
    }
  });
});

describe("resolveEditFile", () => {
  it("accepts a plain name inside the image folder", () => {
    const result = resolveEditFile("/data", "photo.png");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.file).toBe(join("/data", "image", "photo.png"));
  });

  it("refuses paths that escape the image folder", () => {
    expect(resolveEditFile("/data", "../photo.png").ok).toBe(false);
    expect(resolveEditFile("/data", "/etc/passwd").ok).toBe(false);
    expect(resolveEditFile("/data", "sub/photo.png").ok).toBe(false);
  });
});

describe("defaultEditedName", () => {
  it("inserts -edited before the extension", () => {
    expect(defaultEditedName("photo.png")).toBe("photo-edited.png");
    expect(defaultEditedName("photo")).toBe("photo-edited.png");
  });
});

describe("buildEditArgs", () => {
  it("passes input, output and the ops as one JSON argument", () => {
    const args = buildEditArgs("/r/edit-run.py", "/in/a.png", "/out/b.png", [{ op: "grayscale" }]);
    expect(args).toEqual(["/r/edit-run.py", "--input", "/in/a.png", "--output", "/out/b.png", "--ops", JSON.stringify([{ op: "grayscale" }])]);
  });
});

describe("buildRustEditArgs", () => {
  it("passes the same flags without a runner path: the binary is the executable", () => {
    const args = buildRustEditArgs("/in/a.png", "/out/b.png", [{ op: "grayscale" }]);
    expect(args).toEqual(["--input", "/in/a.png", "--output", "/out/b.png", "--ops", JSON.stringify([{ op: "grayscale" }])]);
  });
});

describe("outputFormatNeedsPython", () => {
  it("sends JPEG and WebP to Pillow and everything else to the Rust sidecar", () => {
    expect(outputFormatNeedsPython("/out/a.jpg")).toBe(true);
    expect(outputFormatNeedsPython("/out/a.jpeg")).toBe(true);
    expect(outputFormatNeedsPython("/out/a.JPG")).toBe(true);
    expect(outputFormatNeedsPython("/out/a.webp")).toBe(true);
    expect(outputFormatNeedsPython("/out/a.png")).toBe(false);
    expect(outputFormatNeedsPython("/out/a.bmp")).toBe(false);
    expect(outputFormatNeedsPython("/out/a")).toBe(false);
  });
});

describe("defaultEditRustRunnerPath", () => {
  it("resolves the binary beside the Python runner", () => {
    expect(defaultEditRustRunnerPath("/r/edit-run.py")).toBe(join("/r", process.platform === "win32" ? "edit-rs.exe" : "edit-rs"));
  });
});

describe("rustRunnerAvailable", () => {
  it("refuses a missing binary without probing it", () => {
    let calls = 0;
    expect(rustRunnerAvailable("/no/such/edit-rs", () => { calls++; return { status: 0, stdout: "" }; })).toBe(false);
    expect(calls).toBe(0);
  });

  it("accepts a present binary that answers --help", () => {
    const dir = fixtureDir();
    const fake = join(dir, "edit-rs");
    writeFileSync(fake, "");
    let seen: readonly string[] = [];
    const available = rustRunnerAvailable(fake, (_command, args) => { seen = args; return { status: 0, stdout: "usage: edit-rs" }; });
    expect(available).toBe(true);
    expect(seen).toEqual(["--help"]);
  });

  it("refuses a present binary that fails --help", () => {
    const dir = fixtureDir();
    const fake = join(dir, "edit-rs");
    writeFileSync(fake, "");
    expect(rustRunnerAvailable(fake, () => ({ status: 1, stdout: "" }))).toBe(false);
  });
});

describe("editStatus", () => {
  const okProbe = () => ({ status: 0 as const, stdout: "" });

  it("reports available when Python and Pillow are present", () => {
    expect(editStatus("python3", okProbe).available).toBe(true);
  });

  it("refuses when Python is missing", () => {
    const status = editStatus("python3", () => ({ status: null, stdout: "" }));
    expect(status.available).toBe(false);
    expect(status.reason).toContain("Python was not found");
  });

  it("refuses when Pillow cannot be imported", () => {
    let calls = 0;
    const status = editStatus("python3", () => ({ status: calls++ === 0 ? 0 : 1, stdout: "" }));
    expect(status.available).toBe(false);
    expect(status.reason).toContain("Pillow");
  });

  it("stays available for PNG when Python is missing but the Rust sidecar answers", () => {
    const dir = fixtureDir();
    const fake = join(dir, "edit-rs");
    writeFileSync(fake, "");
    const status = editStatus("python3", () => ({ status: null, stdout: "" }), fake, okProbe);
    expect(status.available).toBe(true);
    expect(status.pythonAvailable).toBe(false);
    expect(status.rustAvailable).toBe(true);
    expect(status.rustRunner).toBe(fake);
  });

  it("refuses when Python is missing and the Rust sidecar is absent too", () => {
    const status = editStatus("python3", () => ({ status: null, stdout: "" }), join(fixtureDir(), "edit-rs"), okProbe);
    expect(status.available).toBe(false);
    expect(status.reason).toContain("Python was not found");
    expect(status.rustAvailable).toBe(false);
  });
});

describe("editImageFile", () => {
  const rustBinary = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "rust", "edit-rs", "target", "release", process.platform === "win32" ? "edit-rs.exe" : "edit-rs");
  const hasRustBinary = existsSync(rustBinary);

  function pixelsHash(file: string): string {
    const out = execFileSync("python3", ["-c", [
      "import hashlib",
      "from PIL import Image",
      "img = Image.open(r'" + file + "')",
      "print(hashlib.md5(img.convert('RGB').tobytes()).hexdigest())",
    ].join("\n")], { encoding: "utf8" });
    return out.trim();
  }

  function runPythonRunner(dir: string, input: string, output: string, ops: unknown): void {
    execFileSync("python3", [join(dirname(fileURLToPath(import.meta.url)), "edit-run.py"), "--input", input, "--output", output, "--ops", JSON.stringify(ops)], { encoding: "utf8", cwd: dir });
  }

  it("reports a missing input instead of failing", async () => {
    const dir = fixtureDir();
    const result = await editImageFile({ input: join(dir, "nope.png"), output: join(dir, "out.png"), ops: [{ op: "grayscale" }] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("no such file");
  });

  it("crops and resizes a generated image, leaving the input untouched", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const output = join(dir, "cropped.png");
    const result = await editImageFile({
      input,
      output,
      ops: [{ op: "crop", x: 0, y: 0, width: 32, height: 24 }, { op: "resize", scale: 0.5 }],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.width).toBe(16);
      expect(result.height).toBe(12);
    }
    expect(existsSync(output)).toBe(true);
    expect(probeImage(input).width).toBe(64);
  });

  it("rotates 90 degrees, swapping width and height", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const output = join(dir, "rotated.png");
    const result = await editImageFile({ input, output, ops: [{ op: "rotate", degrees: 90 }] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.width).toBe(48);
      expect(result.height).toBe(64);
    }
  });

  it("flips horizontally, moving the red half to the right", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const output = join(dir, "flipped.png");
    const result = await editImageFile({ input, output, ops: [{ op: "flip", direction: "horizontal" }] });
    expect(result.ok).toBe(true);
    const probed = probeImage(output);
    expect(probed.pixel[0]).toBeLessThan(100);
    expect(probed.pixel[2]).toBeGreaterThan(100);
  });

  it("applies a named filter and an adjustment in one pass", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const noir = join(dir, "noir.png");
    const noirResult = await editImageFile({ input, output: noir, ops: [{ op: "filter", name: "noir" }] });
    expect(noirResult.ok).toBe(true);
    expect(probeImage(noir).mode).toBe("L");
    const bright = join(dir, "bright.jpg");
    const brightResult = await editImageFile({ input, output: bright, ops: [{ op: "adjust", brightness: 1.5 }] });
    expect(brightResult.ok).toBe(true);
    expect(probeImage(bright).width).toBe(64);
  });

  it("writes WebP through Pillow, unchanged by the Rust wire-in", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const output = join(dir, "edited.webp");
    const result = await editImageFile({ input, output, ops: [{ op: "adjust", brightness: 1.5 }] });
    expect(result.ok).toBe(true);
    expect(probeImage(output).width).toBe(64);
  });

  it.skipIf(!hasRustBinary)("edits PNG through the Rust sidecar with pixels identical to Pillow", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const normalized = normalizeEditOps([
      { op: "rotate", degrees: 45 },
      { op: "filter", name: "warm" },
      { op: "resize", scale: 0.5 },
    ]);
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    const viaRust = join(dir, "rust.png");
    const viaPython = join(dir, "python.png");
    const rustResult = await editImageFile({ input, output: viaRust, ops: normalized.ops, rustRunnerPath: rustBinary });
    expect(rustResult.ok).toBe(true);
    const pythonResult = await editImageFile({ input, output: viaPython, ops: normalized.ops });
    expect(pythonResult.ok).toBe(true);
    expect(probeImage(viaRust).width).toBe(probeImage(viaPython).width);
    expect(probeImage(viaRust).height).toBe(probeImage(viaPython).height);
    expect(pixelsHash(viaRust)).toBe(pixelsHash(viaPython));
  });

  it.skipIf(!hasRustBinary)("still sends JPEG through Pillow when the Rust sidecar is present", async () => {
    const dir = fixtureDir();
    const input = writeFixture(dir);
    const ops: EditOp[] = [{ op: "adjust", brightness: 1.5 }];
    const viaEdit = join(dir, "edited.jpg");
    const direct = join(dir, "direct.jpg");
    const result = await editImageFile({ input, output: viaEdit, ops, rustRunnerPath: rustBinary });
    expect(result.ok).toBe(true);
    runPythonRunner(dir, input, direct, ops);
    const edited = execFileSync("python3", ["-c", "import sys; print(open(sys.argv[1], 'rb').read() == open(sys.argv[2], 'rb').read())", viaEdit, direct], { encoding: "utf8" });
    expect(edited.trim()).toBe("True");
  });
});
