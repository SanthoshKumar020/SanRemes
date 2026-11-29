// Image editing for generated images: crop, resize, rotate, flip, tone
// adjustments and named filter presets, modelled on PhotoCraft's editing
// model (docs/image/photocraft-edit-pipeline.md) but implemented with the
// Pillow sidecar in server/image/edit-run.py — PhotoCraft itself is Rust
// and there is no Rust toolchain on this machine, so nothing of it runs
// here. Edits stay inside the image directory under the data dir: a
// caller-supplied file name can never reach outside it.
import { existsSync, mkdirSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { execFileInGroupAsync } from "../group-exec.ts";
import { defaultPythonProbe, resolvePython, type PythonProbe } from "./diffusers.ts";

export const EDIT_RUNNER = "edit-run.py";
export const MAX_EDIT_OPS = 20;
export const MAX_EDIT_DIMENSION = 4096;

export function defaultEditRunnerPath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), EDIT_RUNNER);
}

export type EditOp =
  | { op: "crop"; x: number; y: number; width: number; height: number }
  | { op: "resize"; width: number; height: number }
  | { op: "resize"; scale: number }
  | { op: "rotate"; degrees: number }
  | { op: "flip"; direction: "horizontal" | "vertical" }
  | { op: "adjust"; brightness?: number; contrast?: number; saturation?: number; sharpness?: number }
  | { op: "grayscale" }
  | { op: "autocontrast"; cutoff?: number }
  | { op: "filter"; name: "warm" | "cool" | "vivid" | "noir" | "sepia" };

export type EditResult =
  | { ok: true; file: string; width: number; height: number; ms: number }
  | { ok: false; reason: string };

const FILTER_NAMES = ["warm", "cool", "vivid", "noir", "sepia"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function intIn(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.floor(value);
  return rounded >= min && rounded <= max ? rounded : null;
}

function factor(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(3, value));
}

function normalizeOp(raw: unknown): EditOp | string {
  if (!isRecord(raw) || typeof raw.op !== "string") return "Each edit step must be an object with an \"op\" name.";
  switch (raw.op) {
    case "crop": {
      const x = intIn(raw.x, 0, MAX_EDIT_DIMENSION);
      const y = intIn(raw.y, 0, MAX_EDIT_DIMENSION);
      const width = intIn(raw.width, 1, MAX_EDIT_DIMENSION);
      const height = intIn(raw.height, 1, MAX_EDIT_DIMENSION);
      if (x === null || y === null || width === null || height === null) return "Crop needs integer x, y, width and height inside the image.";
      return { op: "crop", x, y, width, height };
    }
    case "resize": {
      if (raw.scale !== undefined) {
        if (typeof raw.scale !== "number" || !Number.isFinite(raw.scale) || raw.scale <= 0 || raw.scale > 8) {
          return "Resize scale must be a number above 0 and at most 8.";
        }
        return { op: "resize", scale: raw.scale };
      }
      const width = intIn(raw.width, 1, MAX_EDIT_DIMENSION);
      const height = intIn(raw.height, 1, MAX_EDIT_DIMENSION);
      if (width === null || height === null) return `Resize needs integer width and height between 1 and ${MAX_EDIT_DIMENSION}.`;
      return { op: "resize", width, height };
    }
    case "rotate": {
      if (typeof raw.degrees !== "number" || !Number.isFinite(raw.degrees)) return "Rotate needs degrees as a number.";
      return { op: "rotate", degrees: raw.degrees };
    }
    case "flip": {
      if (raw.direction !== "horizontal" && raw.direction !== "vertical") return "Flip direction must be \"horizontal\" or \"vertical\".";
      return { op: "flip", direction: raw.direction };
    }
    case "adjust": {
      const out: Extract<EditOp, { op: "adjust" }> = { op: "adjust" };
      let seen = false;
      for (const key of ["brightness", "contrast", "saturation", "sharpness"] as const) {
        if (raw[key] === undefined) continue;
        const value = factor(raw[key]);
        if (value === null) return `Adjust ${key} must be a number between 0 and 3.`;
        out[key] = value;
        seen = true;
      }
      if (!seen) return "Adjust needs at least one of brightness, contrast, saturation or sharpness.";
      return out;
    }
    case "grayscale":
      return { op: "grayscale" };
    case "autocontrast": {
      const cutoff = raw.cutoff === undefined ? 0 : raw.cutoff;
      if (typeof cutoff !== "number" || !Number.isFinite(cutoff) || cutoff < 0 || cutoff > 10) {
        return "Autocontrast cutoff must be a number between 0 and 10.";
      }
      return { op: "autocontrast", cutoff };
    }
    case "filter": {
      if (typeof raw.name !== "string" || !(FILTER_NAMES as readonly string[]).includes(raw.name)) {
        return `Filter name must be one of ${FILTER_NAMES.join(", ")}.`;
      }
      return { op: "filter", name: raw.name as (typeof FILTER_NAMES)[number] };
    }
    default:
      return `Unknown edit step "${raw.op}".`;
  }
}

/** Validates a caller-supplied edit list: between 1 and 20 steps, each one a known op with in-range values. */
export function normalizeEditOps(raw: unknown): { ok: true; ops: EditOp[] } | { ok: false; reason: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, reason: "Send at least one edit step." };
  if (raw.length > MAX_EDIT_OPS) return { ok: false, reason: `Send at most ${MAX_EDIT_OPS} edit steps.` };
  const ops: EditOp[] = [];
  for (const step of raw) {
    const normalized = normalizeOp(step);
    if (typeof normalized === "string") return { ok: false, reason: normalized };
    ops.push(normalized);
  }
  return { ok: true, ops };
}

/** A caller-supplied file name confined to the image directory: absolute paths and ".." segments are refused. */
export function resolveEditFile(dataDir: string, name: string): { ok: true; file: string } | { ok: false; reason: string } {
  if (!name || typeof name !== "string") return { ok: false, reason: "Send a file name." };
  if (name.includes("/") || name.includes("\\") || name.includes("..")) {
    return { ok: false, reason: "Send a plain file name inside the image folder, not a path." };
  }
  const imageDir = resolve(join(dataDir, "image"));
  const file = resolve(imageDir, name);
  if (file !== imageDir && !file.startsWith(imageDir + sep)) return { ok: false, reason: "That file is outside the image folder." };
  return { ok: true, file };
}

export function defaultEditedName(inputName: string): string {
  const dot = inputName.lastIndexOf(".");
  const stem = dot > 0 ? inputName.slice(0, dot) : inputName;
  const ext = dot > 0 ? inputName.slice(dot) : ".png";
  return `${stem}-edited${ext}`;
}

export interface EditStatus {
  available: boolean;
  reason: string;
  python: string;
}

export function editStatus(
  python: string,
  probe: PythonProbe = defaultPythonProbe,
): EditStatus {
  const version = probe(python, ["--version"]);
  if (version.status !== 0) {
    return { available: false, reason: `Python was not found (${python}), so image editing cannot run. Install Python 3.10 or newer first.`, python };
  }
  const imports = probe(python, ["-c", "import PIL"]);
  if (imports.status !== 0) {
    return { available: false, reason: "Python has no Pillow installed, so image editing cannot run. Run: pip install Pillow", python };
  }
  return { available: true, reason: "", python };
}

/** The runner's argv after the python executable: input, output, ops as one JSON argument. */
export function buildEditArgs(runnerPath: string, input: string, output: string, ops: EditOp[]): string[] {
  return [runnerPath, "--input", input, "--output", output, "--ops", JSON.stringify(ops)];
}

export interface EditImageOptions {
  input: string;
  output: string;
  ops: EditOp[];
  python?: string;
  runnerPath?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export const DEFAULT_EDIT_TIMEOUT_MS = 60_000;

/** Runs the Pillow sidecar over one generated image and writes the edited copy. The input file is never modified. */
export async function editImageFile(options: EditImageOptions): Promise<EditResult> {
  const started = Date.now();
  const python = resolvePython(options.python);
  const status = editStatus(python);
  if (!status.available) return { ok: false, reason: status.reason };
  if (!existsSync(options.input)) return { ok: false, reason: `Could not open ${basename(options.input)}: no such file.` };
  mkdirSync(dirname(options.output), { recursive: true });
  const runnerPath = options.runnerPath ?? defaultEditRunnerPath();
  try {
    const { stdout } = await execFileInGroupAsync(
      python,
      buildEditArgs(runnerPath, options.input, options.output, options.ops),
      { timeout: options.timeoutMs ?? DEFAULT_EDIT_TIMEOUT_MS, signal: options.signal },
    );
    const parsed = JSON.parse(stdout) as { ok?: boolean; reason?: string; width?: number; height?: number };
    if (!parsed.ok) return { ok: false, reason: typeof parsed.reason === "string" ? parsed.reason : "Editing failed for an unknown reason." };
    return { ok: true, file: options.output, width: parsed.width ?? 0, height: parsed.height ?? 0, ms: Date.now() - started };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `Editing failed: ${message.slice(0, 300)}` };
  }
}
