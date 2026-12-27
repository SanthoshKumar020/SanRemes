import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { ModelCatalog, ProviderDriver } from "../contracts.ts";
import { createOpenAIChatRuntime } from "./openai-chat.ts";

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

/** Starts the bundled local server when Python is present; resolves once it answers /health or gives up. */
export class SanRemesLlmServer {
  private child: ChildProcess | null = null;
  private starting: Promise<boolean> | null = null;
  private readonly url: string;
  private readonly autoStart: boolean;

  constructor(url: string, autoStart: boolean) {
    this.url = url;
    this.autoStart = autoStart;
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
    const port = new URL(this.url).port || "8792";
    for (const [command, prefix] of PYTHON_CANDIDATES) {
      const child = spawn(command, [...prefix, join(runtime, "serve.py")], {
        cwd: runtime,
        env: { ...process.env, SANREMES_LLM_PORT: port },
        stdio: "ignore",
        windowsHide: true,
      });
      const failed = new Promise<boolean>((resolve) => child.once("error", () => resolve(false)));
      for (let attempt = 0; attempt < 24; attempt++) {
        if (await probeSanRemesLlm(this.url)) {
          this.child = child;
          child.once("exit", () => { if (this.child === child) this.child = null; });
          return true;
        }
        if (child.exitCode !== null) break;
        await Promise.race([failed, new Promise((resolve) => setTimeout(resolve, 500))]);
        if (child.exitCode !== null) break;
      }
      child.kill();
    }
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
    signInCommand: "No key or sign-in: SanRemes LLM is a free local specialist for SanRemes help and company tasks. It is small, so hard work is better on Copilot (free) or a Groq key. It needs Python 3 with numpy on this computer to start automatically.",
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
        reason: "SanRemes LLM (Free, Local) could not start on this computer. It needs Python 3 with numpy; install Python, or connect Copilot (free) or Groq in Settings → AI & models → Providers. Nothing was sent to a paid provider.",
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
