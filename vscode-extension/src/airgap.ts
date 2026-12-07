/** The air-gapped profile: when it is on, nothing leaves this machine. Only
 * providers that run locally are allowed, and a local endpoint must point at
 * this machine. Key providers, Copilot and Bot API mode are blocked with a
 * plain message, never silently. The setting is a workspace setting, off by
 * default; the host enforces it before any provider is picked or any key is
 * read. Ollama, LM Studio and the generic local endpoint do not exist as
 * Direct providers yet — this module gates the ids so the providers can be
 * added without changing the gate. */

export type LocalProvider = "ollama" | "lmstudio" | "local";
export type BlockedProvider = "groq" | "gemini" | "openai" | "anthropic" | "deepseek" | "xai" | "mistral" | "copilot" | "bot";

export const AIRGAP_LOCAL_PROVIDERS: readonly LocalProvider[] = ["ollama", "lmstudio", "local"];
export const AIRGAP_SETTING = "sanremes.airgap";
export const AIRGAP_FLAG = "Local only — nothing leaves this machine";

/** Whether a provider id runs entirely on this machine. */
export function isLocalProvider(provider: string): provider is LocalProvider {
  return (AIRGAP_LOCAL_PROVIDERS as readonly string[]).includes(provider);
}

export interface AirgapProfile {
  enabled: boolean;
}

/** A stored setting that is not a boolean fails closed to off. */
export function parseAirgapProfile(value: unknown): AirgapProfile {
  return { enabled: value === true };
}

/** Whether this provider may be used under this profile. */
export function airgapAllowsProvider(profile: AirgapProfile, provider: string): boolean {
  return !profile.enabled || isLocalProvider(provider);
}

/** The plain message for a blocked provider, or null when it is allowed. */
export function airgapBlockReason(profile: AirgapProfile, provider: string): string | null {
  if (airgapAllowsProvider(profile, provider)) return null;
  if (provider === "bot") return "Air-gap is on: Bot API mode sends your work to the desktop app's engine, so it is off while local-only is on.";
  if (provider === "copilot") return "Air-gap is on: Copilot sends your work to GitHub's servers, so it is off while local-only is on.";
  return `Air-gap is on: ${provider} sends your work to its servers, so it is off while local-only is on. Use Ollama, LM Studio, or a local endpoint instead.`;
}

/** The providers from a list that stay usable under this profile, in order. */
export function airgapAllowedProviders<T extends { id: string }>(profile: AirgapProfile, providers: readonly T[]): T[] {
  return providers.filter((provider) => airgapAllowsProvider(profile, provider.id));
}

/** The visible flag for the panel header, or null when air-gap is off. */
export function airgapFlag(profile: AirgapProfile): string | null {
  return profile.enabled ? AIRGAP_FLAG : null;
}

/** Whether a URL points at this machine: localhost, a loopback address, or a
 * .localhost name. Anything else is a remote server, whatever its port. */
export function isLocalEndpoint(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1" || host.endsWith(".localhost");
}

/** The plain message for a local endpoint, or null when it points at this machine. */
export function localEndpointError(url: string): string | null {
  if (!url.trim()) return "A local endpoint needs a URL.";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "That is not a URL — use something like http://127.0.0.1:11434.";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "A local endpoint must be an http or https URL.";
  if (!isLocalEndpoint(url)) return "Air-gap is on: a local endpoint must point at this machine (localhost or 127.0.0.1).";
  return null;
}
