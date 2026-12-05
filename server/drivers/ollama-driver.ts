// Ollama as its own driver, on the OpenAI-compatible contract: a local Ollama server needs no key,
// and its address and catalog are Ollama's own unless the instance says otherwise.
import type { ProviderDriver } from "../contracts.ts";
import { LOCAL_QWEN_MODEL, LOCAL_QWEN_URL } from "../ollama-setup.ts";
import { createOpenAICompatInstance, decodeConfig as decodeOpenAICompatConfig, type OpenAICompatConfig } from "./openai-compat.ts";

const DRIVER_KIND = "ollama";

/** An Ollama config: the OpenAI-compatible one, always on Ollama's catalog and, unless the instance
 * names an address, on this computer's server. A workspace OpenAI-compatible model or routing pin
 * never lands here: it names a model Ollama does not serve. */
export function decodeConfig(raw: unknown): OpenAICompatConfig {
  const config = (raw ?? {}) as Record<string, unknown>;
  const decoded = decodeOpenAICompatConfig({
    ...config,
    url: typeof config.url === "string" && config.url ? config.url : LOCAL_QWEN_URL,
    catalog: "ollama",
  });
  return {
    ...decoded,
    model: typeof config.model === "string" && config.model ? config.model : undefined,
    provider: typeof config.provider === "string" ? config.provider || undefined : undefined,
  };
}

export const OllamaDriver: ProviderDriver<OpenAICompatConfig> = {
  driverKind: DRIVER_KIND,
  metadata: {
    displayName: "Ollama",
    supportsMultipleInstances: true,
    access: "custom",
  },
  models: {
    default: LOCAL_QWEN_MODEL,
    options: [{ id: LOCAL_QWEN_MODEL, label: LOCAL_QWEN_MODEL, custom: true }],
  },
  install: {
    docsUrl: "https://ollama.com/download",
  },
  decodeConfig,
  defaultConfig: () => decodeConfig({}),

  async create(input) {
    return createOpenAICompatInstance({ ...input, config: decodeConfig(input.config) }, DRIVER_KIND);
  },
};
