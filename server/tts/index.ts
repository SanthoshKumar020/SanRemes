import type { AppConfig } from "../config.ts";
import * as chatterbox from "./chatterbox.ts";
import * as openai from "./openai.ts";
import * as grok from "./grok.ts";
import * as fish from "./fish.ts";
import * as gemini from "./gemini.ts";
import * as deepseek from "./deepseek.ts";
import * as systemVoices from "./system-voices.ts";
import type { Voice } from "./voice-types.ts";

/** "system" is the default: the computer's own voices, which need no key and no account. */
export type VoiceProvider = "fish" | "system" | "chatterbox" | "xai" | "gemini" | "openai" | "deepseek";

export class NoVoiceConfigured extends Error {
  // Not a parameter property: the harness runs under strip-only `node --experimental-strip-types`, which rejects one at load.
  readonly reason: "key" | "voice";

  constructor(reason: "key" | "voice", hint?: string) {
    super(
      hint ??
        (reason === "key"
          ? "Add a voice key in Settings on the computer to turn on voice."
          : "Pick a voice in the agent profile."),
    );
    this.reason = reason;
  }
}

/** A bot's voice from another provider's catalog speaks in the workspace's DeepSeek voice. */
const deepseekVoice = (cfg: AppConfig, voiceId?: string) => (deepseek.isDeepSeekVoice(voiceId) ? voiceId : cfg.tts?.voice ?? "");

/**
 * Resolves the active voice synthesis provider from configuration.
 * @param cfg The application configuration.
 * @returns The resolved VoiceProvider name.
 */
export function voiceProvider(cfg: AppConfig): VoiceProvider {
  const provider = cfg.tts?.provider;
  return provider === "deepseek" || provider === "gemini" || provider === "openai" || provider === "xai" || provider === "fish" || provider === "system" || provider === "chatterbox" ? provider : "system";
}

/**
 * Determines whether the credentials or requirements for the active voice provider are met.
 * @param cfg The application configuration.
 * @returns True if provider requirements are configured.
 */
export function providerConfigured(cfg: AppConfig): boolean {
  const provider = voiceProvider(cfg);
  if (provider === "gemini") return Boolean(cfg.tts?.geminiKey);
  if (provider === "openai") return Boolean(cfg.openai?.key);
  if (provider === "deepseek") return Boolean(cfg.deepseek?.key);
  if (provider === "xai") return Boolean(cfg.xai?.key);
  if (provider === "system") return systemVoices.systemVoicesAvailable();
  if (provider === "chatterbox") return Boolean(cfg.tts?.baseUrl?.trim());
  if (provider === "fish") return Boolean(cfg.tts?.fishKey);
  return false;
}

/**
 * Determines whether the active voice provider is fully configured with a valid voice selection.
 * @param cfg The application configuration.
 * @returns True if provider has both key and configured voice.
 */
export function voiceConfigured(cfg: AppConfig): boolean {
  const provider = voiceProvider(cfg);
  if (provider === "gemini") return Boolean(cfg.tts?.geminiKey && gemini.isSupportedVoice(cfg.tts?.voice));
  if (provider === "openai") return Boolean(cfg.openai?.key && cfg.tts?.voice);
  if (provider === "deepseek") return Boolean(cfg.deepseek?.key && deepseek.isDeepSeekVoice(cfg.tts?.voice));
  if (provider === "xai") return Boolean(cfg.xai?.key && cfg.tts?.voice);
  if (provider === "system") {
    return systemVoices.systemVoicesAvailable() && Boolean(cfg.tts?.voice);
  }
  if (provider === "chatterbox") return Boolean(cfg.tts?.baseUrl?.trim() && cfg.tts?.voice);
  if (provider === "fish") return Boolean(cfg.tts?.fishKey && cfg.tts?.voice);
  return false;
}

/**
 * Checks whether voice synthesis is ready to execute with an optional override voice.
 * @param cfg The application configuration.
 * @param voiceId Optional override voice ID.
 * @returns True if ready to synthesize speech.
 */
export function voiceReady(cfg: AppConfig, voiceId?: string): boolean {
  const provider = voiceProvider(cfg);
  if (provider === "gemini") return Boolean(cfg.tts?.geminiKey && gemini.isSupportedVoice(voiceId || cfg.tts?.voice));
  if (provider === "openai") return Boolean(cfg.openai?.key && (voiceId || cfg.tts?.voice));
  if (provider === "deepseek") return Boolean(cfg.deepseek?.key && deepseek.isDeepSeekVoice(deepseekVoice(cfg, voiceId)));
  if (provider === "xai") return Boolean(cfg.xai?.key && (voiceId || cfg.tts?.voice));
  if (provider === "system") {
    return systemVoices.systemVoicesAvailable() && Boolean(voiceId || cfg.tts?.voice);
  }
  if (provider === "chatterbox") return Boolean(cfg.tts?.baseUrl?.trim() && (voiceId || cfg.tts?.voice));
  if (provider === "fish") return Boolean(cfg.tts?.fishKey && (voiceId || cfg.tts?.voice));
  return false;
}

/**
 * Returns a redacted voice configuration descriptor for status and UI display. Never includes the key.
 * @param cfg The application configuration.
 * @returns An object describing the current voice configuration status.
 */
export function describeVoice(cfg: AppConfig) {
  const provider = voiceProvider(cfg);
  return {
    configured: providerConfigured(cfg),
    ready: voiceConfigured(cfg),
    voice: cfg.tts?.voice ?? "",
    provider,
    baseUrl: provider === "chatterbox" ? (cfg.tts?.baseUrl ?? "") : "",
    model: provider === "gemini" ? (cfg.tts?.model || gemini.DEFAULT_GEMINI_MODEL) : provider === "chatterbox" ? (cfg.tts?.model ?? "") : "",
    ...(provider === "fish" ? { fishModel: cfg.tts?.fishModel ?? fish.DEFAULT_FISH_MODEL } : {}),
    ...(cfg.tts?.everyReply ? { everyReply: true as const } : {}),
    ...(cfg.tts?.hearWith === "voicestudio"
      ? {
          hearWith: "voicestudio" as const,
          ...(cfg.tts?.voiceStudioBaseUrl ? { voiceStudioBaseUrl: cfg.tts.voiceStudioBaseUrl } : {}),
          ...(cfg.tts?.voiceStudioModel ? { voiceStudioModel: cfg.tts.voiceStudioModel } : {}),
        }
      : {}),
    ...(cfg.tts?.hearLanguage ? { hearLanguage: cfg.tts.hearLanguage } : {}),
  };
}

/**
 * Verifies an API key with the corresponding speech provider before saving.
 * @param provider The TTS provider name ("fish" | "gemini").
 * @param key The API key to test.
 * @returns Result indicating whether the key is valid.
 */
export function verifyKey(provider: "fish" | "gemini", key: string) {
  if (provider === "fish") return fish.verifyKey(key);
  return gemini.verifyKey(key);
}

/**
 * Lists voices available for the configured TTS provider.
 * @param cfg The application configuration.
 * @param run Optional system runner for native system voices.
 * @param search Optional fish voice search filter.
 * @returns Array of available Voice descriptors.
 */
export async function listVoices(
  cfg: AppConfig,
  run?: systemVoices.Runner,
  search?: fish.VoiceSearch,
): Promise<Voice[]> {
  const provider = voiceProvider(cfg);
  if (provider === "gemini") return cfg.tts?.geminiKey ? gemini.listVoices() : [];
  if (provider === "openai") return cfg.openai?.key ? openai.listVoices() : [];
  if (provider === "deepseek") return cfg.deepseek?.key ? deepseek.listVoices() : [];
  if (provider === "xai") return cfg.xai?.key ? grok.listVoices(cfg.xai.key) : [];
  if (provider === "system") return systemVoices.listSystemVoices(run);
  if (provider === "chatterbox") {
    const baseUrl = cfg.tts?.baseUrl?.trim();
    return baseUrl ? chatterbox.listChatterboxVoices(baseUrl) : [];
  }
  if (provider === "fish") {
    const key = cfg.tts?.fishKey;
    return key ? fish.listVoices(key, search) : [];
  }
  return [];
}

/**
 * Synthesizes text to speech using the currently configured provider.
 * @param cfg The application configuration.
 * @param text The plain text to synthesize into spoken audio.
 * @param voiceId Optional override voice ID.
 * @param run Optional runner for system voices.
 * @param signal Cancels network speech requests when the listener stops playback.
 * @returns Synthesized audio buffer or stream promise.
 */
export function speak(cfg: AppConfig, text: string, voiceId?: string, run?: systemVoices.Runner, signal?: AbortSignal) {
  const provider = voiceProvider(cfg);
  if (provider === "gemini") {
    const key = cfg.tts?.geminiKey;
    if (!key) throw new NoVoiceConfigured("key", "Add a Gemini API key in Settings to use Gemini voice.");
    const voice = voiceId || cfg.tts?.voice;
    if (!voice) throw new NoVoiceConfigured("voice");
    return gemini.synthesize(text, voice, key, cfg.tts?.model, signal);
  }
  if (provider === "openai") return openai.synthesize(text, voiceId || cfg.tts?.voice || "", cfg.openai?.key || "", signal);
  if (provider === "deepseek") return deepseek.synthesize(text, deepseekVoice(cfg, voiceId), cfg.deepseek?.key || "", signal);
  if (provider === "xai") {
    const key = cfg.xai?.key;
    if (!key) throw new NoVoiceConfigured("key", "Add an xAI key in Settings to use Grok voice.");
    const voice = voiceId || cfg.tts?.voice;
    if (!voice) throw new NoVoiceConfigured("voice");
    return grok.synthesize(text, voice, key, signal);
  }
  if (provider === "system") {
    const voice = voiceId || cfg.tts?.voice;
    if (!systemVoices.systemVoicesAvailable() && !run) throw new NoVoiceConfigured("key");
    if (!voice) throw new NoVoiceConfigured("voice");
    return systemVoices.synthesizeSystem(text, voice, run);
  }
  if (provider === "chatterbox") {
    const baseUrl = cfg.tts?.baseUrl?.trim();
    if (!baseUrl) {
      throw new NoVoiceConfigured(
        "key",
        "Add the address of your Chatterbox server in Settings on the computer to turn on voice.",
      );
    }
    const voice = voiceId || cfg.tts?.voice;
    if (!voice) throw new NoVoiceConfigured("voice");
    return chatterbox.synthesizeChatterbox(text, voice, baseUrl, cfg.tts?.model, signal);
  }
  if (provider === "fish") {
    const key = cfg.tts?.fishKey;
    if (!key) {
      throw new NoVoiceConfigured(
        "key",
        "Add a Fish Audio key in Settings on the computer to turn on voice.",
      );
    }
    const voice = voiceId || cfg.tts?.voice;
    if (!voice) throw new NoVoiceConfigured("voice");
    return fish.synthesize(text, voice, key, cfg.tts?.fishModel, signal);
  }
  throw new NoVoiceConfigured("key");
}

export type { Voice } from "./voice-types.ts";
