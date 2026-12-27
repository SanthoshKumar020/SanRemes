import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { ModelCatalog, ProviderDriver } from "../contracts.ts";
import { createOpenAIChatRuntime } from "./openai-chat.ts";
import {
  SanRemesLlmBootstrap,
  type SanRemesLlmBootstrapState,
} from "./sanremes-llm-bootstrap.ts";

export const SANREMES_LLM_URL = "http://127.0.0.1:8792/v1";
export const SANREMES_LLM_MODEL = "sanremes-llm-v2";
// The local server ignores the key; the OpenAI-compatible request still carries one.
const PLACEHOLDER_KEY = "sanremes-local";
const MODELS: ModelCatalog = {
  default: SANREMES_LLM_MODEL,
  options: [{ id: SANREMES_LLM_MODEL, label: "SanRemes LLM v2 (Free, Local)", contextWindow: 512 }],
};
const configSchema = z.object({
  url: z.string().trim().url().default(SANREMES_LLM_URL),
  model: z.string().trim().min(1).optional(),
  autoStart: z.boolean().default(true),
});
type SanRemesLlmConfig = z.output<typeof configSchema>;

function decodeConfig(raw: unknown): SanRemesLlmConfig {
  const config = configSchema.parse(raw ?? {});
  config.url = config.url.replace(/\/+$/, "");
  const url = new URL(config.url);
  if (!(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("SanRemes LLM runs on this computer only (127.0.0.1).");
  }
  return config;
}

export async function probeSanRemesLlm(url: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const origin = url.replace(/\/v1$/, "");
    const response = await fetchImpl(`${origin}/health`, { redirect: "error", signal: AbortSignal.timeout(1_500) });
    if (!response.ok) return false;
    const body = await response.json().catch(() => null) as { status?: unknown; model?: unknown } | null;
    return body?.status === "ok";
  } catch {
    return false;
  }
}

/** Where the bundled runtime (serve.py + weights) lives: env override, packaged resources, or the repo checkout. */
export function sanRemesLlmRuntimeDir(env: NodeJS.ProcessEnv = process.env): string | null {
  const candidates = [
    env.SANREMES_LLM_RUNTIME,
    env.SANREMES_RESOURCES_PATH ? join(env.SANREMES_RESOURCES_PATH, "sanremes-llm-runtime") : undefined,
    join(dirname(fileURLToPath(import.meta.url)), "..", "..", "sanremes-llm-runtime"),
    join(process.cwd(), "sanremes-llm-runtime"),
  ].filter((candidate): candidate is string => Boolean(candidate));
  return candidates.find((candidate) => existsSync(join(candidate, "serve.py"))) ?? null;
}

const PYTHON_CANDIDATES: ReadonlyArray<readonly [string, readonly string[]]> = process.platform === "win32"
  ? [["py", ["-3"]], ["python", []], ["python3", []]]
  : [["python3", []], ["python", []]];

/** Honest setup copy for when the local server cannot start; never a paid fallback. */
export function sanRemesLlmSetupReason(
  bootstrapState: SanRemesLlmBootstrapState,
  bootstrapSupported: boolean,
): string {
  const offer = "Connect Copilot (free) or Groq in Settings → AI & models → Providers instead. Nothing was sent to a paid provider.";
  if (bootstrapState.status === "failed") {
    return `SanRemes LLM (Free, Local) could not start on this computer. Its automatic one-time download of Python + numpy (~24 MB) failed (${bootstrapState.reason}); it needs internet once, then it runs fully offline with no key. ${offer}`;
  }
  if (bootstrapSupported) {
    return `SanRemes LLM (Free, Local) is not running yet. On first use it downloads Python + numpy (~24 MB) automatically, once, with no key, then runs fully offline. ${offer}`;
  }
  return `SanRemes LLM (Free, Local) could not start on this computer. It needs Python 3 with numpy; install Python, or ${offer.charAt(0).toLowerCase()}${offer.slice(1)}`;
}

export interface SanRemesLlmServerDeps {
  bootstrap?: SanRemesLlmBootstrap;
  pythonCandidates?: ReadonlyArray<readonly [string, readonly string[]]>;
  now?: () => number;
}

const BOOTSTRAP_RETRY_COOLDOWN_MS = 5 * 60_000;

/**
 * Starts the bundled local server: an already-installed bootstrapped Python
 * first, then any system Python, then the one-time automatic download.
 * Resolves once the server answers /health or every route has given up.
 */
export class SanRemesLlmServer {
  private child: ChildProcess | null = null;
  private starting: Promise<boolean> | null = null;
  private readonly url: string;
  private readonly autoStart: boolean;
  private readonly bootstrap: SanRemesLlmBootstrap;
  private readonly pythonCandidates: ReadonlyArray<readonly [string, readonly string[]]>;
  private readonly now: () => number;
  private lastBootstrapFailureAt = Number.NEGATIVE_INFINITY;

  constructor(url: string, autoStart: boolean, deps: SanRemesLlmServerDeps = {}) {
    this.url = url;
    this.autoStart = autoStart;
    this.bootstrap = deps.bootstrap ?? new SanRemesLlmBootstrap();
    this.pythonCandidates = deps.pythonCandidates ?? PYTHON_CANDIDATES;
    this.now = deps.now ?? Date.now;
  }

  get bootstrapState(): SanRemesLlmBootstrapState {
    return this.bootstrap.state;
  }

  setupReason(): string {
    return sanRemesLlmSetupReason(this.bootstrap.state, this.bootstrap.plan !== null);
  }

  async ensureRunning(): Promise<boolean> {
    if (await probeSanRemesLlm(this.url)) return true;
    if (!this.autoStart) return false;
    this.starting ??= this.start().finally(() => { this.starting = null; });
    return this.starting;
  }

  private async start(): Promise<boolean> {
    const runtime = sanRemesLlmRuntimeDir();
    if (!runtime) return false;
    const installed = this.bootstrap.installedPythonPath();
    if (installed && await this.tryPython(installed, [], runtime)) return true;
    for (const [command, prefix] of this.pythonCandidates) {
      if (await this.tryPython(command, prefix, runtime)) return true;
    }
    if (!installed && this.bootstrap.plan
      && this.now() - this.lastBootstrapFailureAt >= BOOTSTRAP_RETRY_COOLDOWN_MS) {
      const pythonPath = await this.bootstrap.ensureInstalled().catch(() => {
        this.lastBootstrapFailureAt = this.now();
        return null;
      });
      if (pythonPath && await this.tryPython(pythonPath, [], runtime)) return true;
    }
    return false;
  }

  private async tryPython(command: string, prefix: readonly string[], runtime: string): Promise<boolean> {
    const port = new URL(this.url).port || "8792";
    const child = spawn(command, [...prefix, join(runtime, "serve.py")], {
      cwd: runtime,
      env: { ...process.env, SANREMES_LLM_PORT: port },
      stdio: "ignore",
      windowsHide: true,
    });
    let exited = false;
    child.once("error", () => { exited = true; });
    child.once("exit", () => { exited = true; });
    for (let attempt = 0; attempt < 24; attempt++) {
      if (await probeSanRemesLlm(this.url)) {
        this.child = child;
        child.once("exit", () => { if (this.child === child) this.child = null; });
        return true;
      }
      if (exited || child.exitCode !== null) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (exited || child.exitCode !== null) break;
    }
    child.kill();
    return false;
  }

  stop(): void {
    this.child?.kill();
    this.child = null;
  }
}

export const SanRemesLlmDriver: ProviderDriver<SanRemesLlmConfig> = {
  driverKind: "sanremesLlm",
  metadata: { displayName: "SanRemes LLM (Free, Local)", access: "custom" },
  models: MODELS,
  install: {
    settings: "connections",
    signInCommand: "No key or sign-in: SanRemes LLM is a free local specialist for SanRemes help and company tasks. It is small, so hard work is better on Copilot (free) or a Groq key. On first use it downloads Python + numpy (~24 MB) automatically, once, then runs fully offline; a Python 3 with numpy already on this computer is used instead when present.",
  },
  decodeConfig,
  defaultConfig: () => decodeConfig({}),
  async create(input) {
    const { config } = input;
    const server = new SanRemesLlmServer(config.url, config.autoStart);
    const catalog: ModelCatalog = config.model && config.model !== SANREMES_LLM_MODEL
      ? { default: config.model, options: [{ id: config.model, label: config.model, contextWindow: 512 }, ...MODELS.options] }
      : MODELS;
    const runtime = createOpenAIChatRuntime({
      input, driverKind: "sanremesLlm", apiKey: PLACEHOLDER_KEY, apiUrl: config.url,
      tools: false, computerUse: false, imageInput: () => false, localModel: true,
      models: () => catalog,
      requestBody: (model, messages, stream) => ({ model, messages, stream, temperature: 0, rag: false }),
      httpErrorLabel: "SanRemes LLM",
      missingKeyError: "SanRemes LLM needs no key; its local server is not answering.",
      unavailableReason: "SanRemes LLM local server is not running.",
      serverUnavailable: async () => await server.ensureRunning() ? null : {
        reason: server.setupReason(),
      },
      timeoutMs: 120_000,
      nativeLog: {
        source: "sanremes-llm.chat.completions",
        outgoing: (_turn, messages, model) => ({ model, messageCount: messages.length }),
        incoming: ({ text, reasoning, usage }) => ({ textLength: text.length, reasoningLength: reasoning.length, usage }),
      },
    });
    return {
      ...runtime,
      dispose: async () => {
        server.stop();
        await runtime.dispose();
      },
    };
  },
};
