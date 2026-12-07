/** The provider contract: one shape for every Direct provider, so the panel
 * and the tests talk to a provider without knowing which API hides behind
 * it. Copilot is not here — it takes no key and no DirectConfig, and stays
 * behind src/copilotChat.ts. This module never imports "vscode". */

import {
  directProviderInfo,
  listDirectModels,
  probeDirect,
  sendDirectMessage,
  sendDirectMessageStream,
  type DirectChatMessage,
  type DirectConfig,
  type DirectProbeResult,
  type KeyProvider,
} from "./directApi";

export interface Provider {
  readonly id: KeyProvider;
  readonly label: string;
  readonly needsKey: boolean;
  readonly defaultModel: string;
  readonly models: readonly string[];
  sendMessage(config: DirectConfig, messages: DirectChatMessage[]): Promise<string>;
  listModels(config: DirectConfig): Promise<string[]>;
  /** Absent for providers whose panel path is not wired yet (Bedrock,
   * Vertex AI): the adapter never offers a stream it cannot run. */
  stream?(config: DirectConfig, messages: DirectChatMessage[], onToken: (token: string) => void): Promise<string>;
  testConnection(config: DirectConfig): Promise<DirectProbeResult>;
}

/** One adapter per Direct provider, built from the provider table so a new
 * entry in DIRECT_PROVIDERS needs no new code here. */
export function directProviderAdapter(id: KeyProvider): Provider {
  const info = directProviderInfo(id);
  const provider: Provider = {
    id,
    label: info.label,
    needsKey: info.needsKey,
    defaultModel: info.defaultModel,
    models: info.models,
    sendMessage: (config, messages) => sendDirectMessage({ ...config, provider: id }, messages),
    listModels: (config) => listDirectModels({ ...config, provider: id }),
    testConnection: (config) => probeDirect({ ...config, provider: id }),
  };
  if (info.client === "chatCompletions" || info.client === "gemini" || info.client === "anthropic" || info.client === "azure") {
    provider.stream = (config, messages, onToken) => sendDirectMessageStream({ ...config, provider: id }, messages, onToken);
  }
  return provider;
}

/** Every Direct provider except Copilot, in table order. */
export function listProviders(): Provider[] {
  return (["groq", "gemini", "openai", "anthropic", "deepseek", "xai", "mistral", "openrouter", "ollama", "lmstudio", "custom", "together", "fireworks", "azure", "bedrock", "vertex"] as const).map((id) =>
    directProviderAdapter(id),
  );
}
