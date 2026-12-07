// Optional local vision: the bot describes a picture or a video frame on this machine, with no key and no network
// at describe time. The model is SmolVLM2-500M (HuggingFaceTB/SmolVLM2-500M-Video-Instruct, Apache-2.0),
// converted to LiteRT-LM by litert-community and run by the litert-lm Python package. The 363 MB model file is
// never bundled with the app: it downloads on demand, only through downloadModel, which nothing here calls
// implicitly. Without the runtime or the model, describeImage refuses in plain words and the app works as before.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

import { defaultDataDir } from "../data-dir.ts";
import { execFileInGroupAsync } from "../group-exec.ts";

export const SMOLVLM2_REPO = "litert-community/SmolVLM2-500M";
export const SMOLVLM2_FILE = "SmolVLM2-500M.litertlm";
export const SMOLVLM2_BASE_MODEL = "HuggingFaceTB/SmolVLM2-500M-Video-Instruct";
export const SMOLVLM2_BYTES = 363085824;
export const SMOLVLM2_SHA256 = "7b432bbc0a5c54ba15ecb2f039a7711c1cfb1fe38badec01397a076b5043f74e";
export const SMOLVLM2_URL = `https://huggingface.co/${SMOLVLM2_REPO}/resolve/main/${SMOLVLM2_FILE}`;
export const SMOLVLM2_LICENSE = "Apache-2.0";
export const DEFAULT_SMOLVLM2_TIMEOUT_MS = 300_000;
export const DEFAULT_SMOLVLM2_MAX_TOKENS = 128;
const MAX_TOKENS_LIMIT = 512;
const MAX_PROMPT_CHARS = 2000;

export interface SmolVlm2Options {
  modelDir?: string;
  python?: string;
  runnerPath?: string;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}

export interface SmolVlm2Status {
  available: boolean;
  reason: string;
  python: string | null;
  modelPath: string;
  runnerPath: string;
}

export type SmolVlm2Answer = { ok: true; text: string } | { ok: false; reason: string };

export type SmolVlm2Result = { ok: true; text: string; ms: number } | { ok: false; reason: string };

export type SmolVlm2Download =
  | { ok: true; path: string; bytes: number; already: boolean }
  | { ok: false; reason: string };

export function defaultRunnerPath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "smolvlm2-run.py");
}

export function resolveModelDir(options: SmolVlm2Options = {}): string {
  const env = options.env ?? process.env;
  if (options.modelDir) return options.modelDir;
  if (env.SANREMES_SMOLVLM2_DIR?.trim()) return env.SANREMES_SMOLVLM2_DIR.trim();
  return join(defaultDataDir(env), "vision", "smolvlm2");
}

export function resolveModelPath(options: SmolVlm2Options = {}): string {
  return join(resolveModelDir(options), SMOLVLM2_FILE);
}

export function clampMaxTokens(value: number | undefined, fallback = DEFAULT_SMOLVLM2_MAX_TOKENS): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(MAX_TOKENS_LIMIT, Math.floor(value)));
}

/** The runner's argv after the python executable: script, model, image, prompt, token cap. */
export function buildRunnerArgs(
  runnerPath: string,
  modelPath: string,
  imagePath: string,
  prompt: string,
  maxTokens?: number,
): string[] {
  return [
    runnerPath,
    "--model", modelPath,
    "--image", imagePath,
    "--prompt", prompt.slice(0, MAX_PROMPT_CHARS),
    "--max-tokens", String(clampMaxTokens(maxTokens)),
  ];
}

function venvPython(modelDir: string): string {
  return process.platform === "win32"
    ? join(modelDir, "venv", "Scripts", "python.exe")
    : join(modelDir, "venv", "bin", "python");
}

function pythonCandidates(options: SmolVlm2Options, modelDir: string): string[] {
  const env = options.env ?? process.env;
  const candidates: string[] = [];
  const explicit = options.python?.trim() || env.SANREMES_SMOLVLM2_PYTHON?.trim();
  if (explicit) candidates.push(explicit);
  const venv = venvPython(modelDir);
  if (existsSync(venv)) candidates.push(venv);
  candidates.push("python3", "python");
  return [...new Set(candidates)];
}

function pythonHasRuntime(python: string): boolean {
  try {
    return spawnSync(python, ["-c", "import litert_lm"], { timeout: 30_000, stdio: "ignore", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
}

function resolvePython(options: SmolVlm2Options, modelDir: string): string | null {
  for (const candidate of pythonCandidates(options, modelDir)) {
    if (pythonHasRuntime(candidate)) return candidate;
  }
  return null;
}

/** Whether local vision can run on this machine, and why not when it cannot. */
export function smolVlm2Status(options: SmolVlm2Options = {}): SmolVlm2Status {
  const modelDir = resolveModelDir(options);
  const modelPath = join(modelDir, SMOLVLM2_FILE);
  const runnerPath = options.runnerPath ?? defaultRunnerPath();
  const unavailable = (reason: string, python: string | null = null): SmolVlm2Status =>
    ({ available: false, reason, python, modelPath, runnerPath });
  if (!existsSync(runnerPath)) return unavailable("Local vision is not set up: its runner script is missing from the install.");
  if (!existsSync(modelPath)) {
    return unavailable("Local vision is not set up yet: the SmolVLM2 model file has not been downloaded. Download it to turn local vision on.");
  }
  try {
    if (statSync(modelPath).size !== SMOLVLM2_BYTES) {
      return unavailable("The downloaded SmolVLM2 model file looks incomplete. Download it again to turn local vision on.");
    }
  } catch {
    return unavailable("The downloaded SmolVLM2 model file could not be read. Download it again to turn local vision on.");
  }
  const python = resolvePython(options, modelDir);
  if (!python) {
    return unavailable("Local vision is not set up: Python with the litert-lm package was not found on this machine.");
  }
  return { available: true, reason: "", python, modelPath, runnerPath };
}

/** The runner prints one JSON object to stdout; anything else means its answer could not be read. */
export function parseRunnerOutput(stdout: string): SmolVlm2Answer {
  try {
    const parsed: unknown = JSON.parse(stdout.trim());
    if (typeof parsed === "object" && parsed !== null && "ok" in parsed) {
      if (parsed.ok === true && "text" in parsed && typeof parsed.text === "string" && parsed.text.trim()) {
        return { ok: true, text: parsed.text.trim() };
      }
      if (parsed.ok === false && "error" in parsed && typeof parsed.error === "string" && parsed.error.trim()) {
        return { ok: false, reason: `Local vision could not describe the picture: ${parsed.error.trim().slice(0, 500)}` };
      }
    }
  } catch {}
  return { ok: false, reason: "Local vision gave an answer that could not be read." };
}

/** Describe one image with the local model. Paths reach the runner as argv, never through a shell. */
export async function describeImage(imagePath: string, prompt: string, options: SmolVlm2Options = {}): Promise<SmolVlm2Result> {
  const started = Date.now();
  const trimmed = prompt.trim();
  if (!trimmed) return { ok: false, reason: "Say what to ask about the picture." };
  try {
    if (!statSync(imagePath).isFile()) return { ok: false, reason: "That picture could not be found." };
  } catch {
    return { ok: false, reason: "That picture could not be found." };
  }
  const status = smolVlm2Status(options);
  if (!status.available || !status.python) return { ok: false, reason: status.reason };
  const args = buildRunnerArgs(status.runnerPath, status.modelPath, imagePath, trimmed, options.maxTokens);
  try {
    const { stdout } = await execFileInGroupAsync(status.python, args, {
      timeout: options.timeoutMs ?? DEFAULT_SMOLVLM2_TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
      signal: options.signal,
    });
    const answer = parseRunnerOutput(stdout);
    return answer.ok ? { ok: true, text: answer.text, ms: Date.now() - started } : answer;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The local vision run failed.";
    return { ok: false, reason: `Local vision could not describe the picture: ${detail.slice(-500)}` };
  }
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

async function modelFileVerified(path: string): Promise<boolean> {
  try {
    return statSync(path).size === SMOLVLM2_BYTES && (await sha256File(path)) === SMOLVLM2_SHA256;
  } catch {
    return false;
  }
}

/**
 * Download the model file into the model directory and verify its size and SHA-256. This is the only place the
 * model is downloaded, and nothing in this module calls it on its own: the person approves the download first.
 */
export async function downloadModel(options: SmolVlm2Options = {}): Promise<SmolVlm2Download> {
  const modelDir = resolveModelDir(options);
  const modelPath = join(modelDir, SMOLVLM2_FILE);
  if (await modelFileVerified(modelPath)) return { ok: true, path: modelPath, bytes: SMOLVLM2_BYTES, already: true };
  const fetchImpl = options.fetchImpl ?? fetch;
  const tempPath = `${modelPath}.download`;
  try {
    mkdirSync(modelDir, { recursive: true });
    const response = await fetchImpl(SMOLVLM2_URL, { redirect: "follow", signal: options.signal });
    if (!response.ok || !response.body) {
      return { ok: false, reason: `The SmolVLM2 model could not be downloaded (the file host answered ${response.status}).` };
    }
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), createWriteStream(tempPath));
    if (!(await modelFileVerified(tempPath))) {
      unlinkSync(tempPath);
      return { ok: false, reason: "The downloaded SmolVLM2 model file did not match its expected size or checksum, so it was discarded. Try the download again." };
    }
    renameSync(tempPath, modelPath);
    return { ok: true, path: modelPath, bytes: SMOLVLM2_BYTES, already: false };
  } catch (error) {
    try { unlinkSync(tempPath); } catch {}
    if (error instanceof Error && error.name === "AbortError") return { ok: false, reason: "The SmolVLM2 download was stopped." };
    const detail = error instanceof Error ? error.message : "The download failed.";
    return { ok: false, reason: `The SmolVLM2 model could not be downloaded: ${detail.slice(-300)}` };
  }
}
