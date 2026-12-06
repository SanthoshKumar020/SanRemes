// Document parsing through LiteParse (@llamaindex/liteparse, Apache-2.0).
// The package is loaded dynamically, so a missing or broken native module
// can never break startup; callers fall back to the unpdf path instead.
// The OCRia-nano-1 weights are never bundled: they live in the LiteParse
// model directory on the person's own machine, downloaded only after they
// accept the model licence in Settings, and LiteParse+Tesseract is the
// backend until then.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { AppConfig } from "../config.ts";

export const OCRIA_MODEL_NAME = "ocria-nano";
export const OCRIA_MODEL_LICENSE_URL = "https://huggingface.co/llamaindex/OCRia-nano-1/blob/main/LICENSE";
// A first parse loads the ONNX models and warms the runtime; later parses in
// the same process are the fast path. 60s covers the first parse on a slow
// laptop without letting a rogue document stall a turn.
export const LITEPARSE_TIMEOUT_MS = 60_000;
const LITEPARSE_WORKERS = 2;

export type LiteParseBackend = "tesseract" | "ocria-nano";

export type LiteParseFailureReason = "liteparse-unavailable" | "ocria-models-missing" | "parse-failed" | "timeout";

export type LiteParseResult =
  | { ok: true; text: string; backend: LiteParseBackend; pages: number }
  | { ok: false; reason: LiteParseFailureReason };

export function liteParseModelDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.LITEPARSE_MODEL_DIR?.trim();
  if (override) return override;
  if (process.platform === "win32") {
    const localAppData = env.LOCALAPPDATA?.trim() || join(homedir(), "AppData", "Local");
    return join(localAppData, "liteparse", "models");
  }
  return join(homedir(), ".cache", "liteparse", "models");
}

export interface OcriaModelStatus {
  installed: boolean;
  version?: string;
  sizeBytes?: number;
}

function dirSizeBytes(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    try {
      if (entry.isDirectory()) total += dirSizeBytes(path);
      else total += statSync(path).size;
    } catch {
      continue;
    }
  }
  return total;
}

export function ocriaModelStatus(env: NodeJS.ProcessEnv = process.env): OcriaModelStatus {
  const dir = join(liteParseModelDir(env), OCRIA_MODEL_NAME);
  if (!existsSync(dir)) return { installed: false };
  let version: string | undefined;
  try {
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { version?: unknown };
    if (typeof manifest.version === "string") version = manifest.version;
  } catch {
    version = undefined;
  }
  let sizeBytes: number | undefined;
  try {
    sizeBytes = dirSizeBytes(dir);
  } catch {
    sizeBytes = undefined;
  }
  return { installed: true, ...(version ? { version } : {}), ...(sizeBytes !== undefined ? { sizeBytes } : {}) };
}

type LiteParseModule = typeof import("@llamaindex/liteparse");

let modulePromise: Promise<LiteParseModule> | null = null;

function loadModule(): Promise<LiteParseModule> {
  modulePromise ??= import("@llamaindex/liteparse").catch((error: unknown) => {
    modulePromise = null;
    throw error;
  });
  return modulePromise;
}

let cachedParser: { backend: LiteParseBackend; parser: InstanceType<LiteParseModule["LiteParse"]> } | null = null;

async function parserFor(backend: LiteParseBackend, load: () => Promise<LiteParseModule>): Promise<InstanceType<LiteParseModule["LiteParse"]>> {
  if (cachedParser?.backend === backend) return cachedParser.parser;
  const { LiteParse } = await load();
  const parser = new LiteParse({ ocrBackend: backend, outputFormat: "markdown", numWorkers: LITEPARSE_WORKERS, quiet: true });
  cachedParser = { backend, parser };
  return parser;
}

export function __resetLiteParseForTests(): void {
  cachedParser = null;
  modulePromise = null;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("liteparse timed out")), ms);
      timer.unref?.();
    }),
  ]).finally(() => clearTimeout(timer));
}

export interface LiteParseOptions {
  backend?: LiteParseBackend;
  timeoutMs?: number;
  load?: () => Promise<LiteParseModule>;
}

export async function parseDocumentWithLiteParse(
  input: Buffer | Uint8Array,
  opts: LiteParseOptions = {},
): Promise<LiteParseResult> {
  const load = opts.load ?? loadModule;
  const timeoutMs = opts.timeoutMs ?? LITEPARSE_TIMEOUT_MS;
  const requested = opts.backend ?? "tesseract";
  const backends: LiteParseBackend[] = requested === "ocria-nano" ? ["ocria-nano", "tesseract"] : ["tesseract"];
  for (const backend of backends) {
    let parser: InstanceType<LiteParseModule["LiteParse"]>;
    try {
      parser = await parserFor(backend, load);
    } catch {
      if (backend === "ocria-nano") continue;
      return { ok: false, reason: "liteparse-unavailable" };
    }
    try {
      const result = await withTimeout(parser.parse(input), timeoutMs);
      const text = (result.text ?? "").trim();
      return { ok: true, text, backend, pages: result.totalPages };
    } catch (error) {
      const timedOut = error instanceof Error && error.message === "liteparse timed out";
      if (timedOut) {
        if (backend === "ocria-nano") continue;
        return { ok: false, reason: "timeout" };
      }
      if (backend === "ocria-nano") continue;
      return { ok: false, reason: "parse-failed" };
    }
  }
  return { ok: false, reason: "ocria-models-missing" };
}

export interface DocumentParsingStatus {
  enabled: boolean;
  ocriaAccepted: boolean;
  ocriaInstalled: boolean;
  ocriaVersion?: string;
  ocriaSizeBytes?: number;
}

export function documentParsingStatus(cfg: AppConfig): DocumentParsingStatus {
  const model = ocriaModelStatus();
  return {
    enabled: cfg.documentParsing?.liteparse === true,
    ocriaAccepted: Boolean(cfg.documentParsing?.ocriaAcceptedAt),
    ocriaInstalled: model.installed,
    ...(model.version ? { ocriaVersion: model.version } : {}),
    ...(model.sizeBytes !== undefined ? { ocriaSizeBytes: model.sizeBytes } : {}),
  };
}

/** The backend a document parse uses, or null when enhanced parsing is off:
 * OCRia-nano-1 only once the person accepted its licence and the weights
 * are on this machine; bundled Tesseract otherwise. */
export function liteParseBackendFor(cfg: AppConfig): LiteParseBackend | null {
  if (cfg.documentParsing?.liteparse !== true) return null;
  if (cfg.documentParsing?.ocriaAcceptedAt && ocriaModelStatus().installed) return "ocria-nano";
  return "tesseract";
}

export interface LiteParseResolveOptions {
  liteparse?: boolean;
  backend?: LiteParseBackend;
}

export function resolveLiteParseBackend(opts: LiteParseResolveOptions, cfg: AppConfig): LiteParseBackend | null {
  if (opts.backend) return opts.backend;
  if (opts.liteparse === false) return null;
  if (opts.liteparse === true) return liteParseBackendFor(cfg) ?? "tesseract";
  return liteParseBackendFor(cfg);
}

export interface LiteParseAttempt {
  text: string;
  backend: LiteParseBackend;
  pages: number;
}

/** One LiteParse attempt: null when disabled or when LiteParse cannot run,
 * so the caller falls back to the unpdf path. Never throws. */
export async function tryLiteParseDocument(
  input: Buffer | Uint8Array,
  opts: Omit<LiteParseOptions, "backend"> & { backend?: LiteParseBackend | null } = {},
): Promise<LiteParseAttempt | null> {
  if (!opts.backend) return null;
  const result = await parseDocumentWithLiteParse(input, { ...opts, backend: opts.backend });
  if (!result.ok) return null;
  return { text: result.text, backend: result.backend, pages: result.pages };
}

export async function pullOcriaModels(load: () => Promise<LiteParseModule> = loadModule): Promise<OcriaModelStatus> {
  const { models } = await load();
  await models.pull(OCRIA_MODEL_NAME);
  const status = ocriaModelStatus();
  if (!status.installed) throw new Error("The OCRia-nano-1 download did not complete.");
  return status;
}

export async function removeOcriaModels(load: () => Promise<LiteParseModule> = loadModule): Promise<boolean> {
  const { models } = await load();
  return models.rm(OCRIA_MODEL_NAME) !== undefined;
}
