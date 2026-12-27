// The default AI: the saved default model selection, a provider key (in config.json, or in the environment the app
// reads it from), or an instance carrying driver configuration or a custom endpoint. A saved selection naming an
// instance this install hid or switched off counts for nothing, the way selectDefaultModelSelection treats it: the
// app sends new bots to setup rather than silently to another provider. No settings file yet is fine — the server
// runs on defaults until setup writes one. Plan sign-ins (Copilot, Claude, ChatGPT) live outside this file, in the
// provider's own sign-in and the Vault, so a person signed in only that way, with no saved default, reads as not
// configured here. Never fixed: signing in or adding a key is the person's step, so the check points at it instead.
import type { DoctorCheck } from "../types.ts";
import { asRecord, nonEmpty, readConfig } from "./config-file.ts";

/** The config sections holding a provider's API key (AppConfig in server/config.ts). Values are never quoted. */
const KEY_SECTIONS = ["groq", "anthropic", "openai", "openrouter", "xai", "mistral", "cerebras", "deepseek", "meta", "greenference", "modelgo", "openaiCompat", "treg"] as const;

/** The environment variables loadConfig reads a provider key from; the desktop shell injects them at spawn. */
const KEY_ENV = ["MISTRAL_API_KEY", "CEREBRAS_API_KEY", "SANREMES_GROQ_API_KEY", "SANREMES_META_API_KEY", "SANREMES_DEEPSEEK_API_KEY", "SANREMES_GREENFERENCE_API_KEY", "SANREMES_MODELGO_API_KEY", "XAI_API_KEY", "SANREMES_TREG_KEY", "SANREMES_ANTHROPIC_API_KEY", "SANREMES_OPENAI_API_KEY", "SANREMES_OPENROUTER_API_KEY", "OPENAI_COMPAT_API_KEY", "OPENCODE_API_KEY"] as const;

const CONNECT = "SanRemes LLM (Free, Local) is the default when no provider is connected; on first use it downloads Python + numpy (~24 MB) automatically, once, with no key, or uses a Python 3 with numpy already on this computer. For stronger models, connect an AI in Settings → AI models → Providers — sign in with Copilot, Claude or ChatGPT, or add a Groq API key — then pick it as the default model.";

function savedDefault(config: Record<string, unknown>, instances: Record<string, unknown>): { instanceId: string; model: string } | null {
  const selections = [
    asRecord(config.defaultModelSelection),
    asRecord(asRecord(asRecord(config.newBotDefaults)?.profile)?.modelSelection),
  ];
  for (const selection of selections) {
    if (!selection || !nonEmpty(selection.instanceId) || !nonEmpty(selection.model)) continue;
    const instance = asRecord(instances[selection.instanceId]);
    if (instance && (instance.hidden === true || instance.enabled === false)) continue;
    return { instanceId: selection.instanceId, model: selection.model };
  }
  return null;
}

function keyConfigured(config: Record<string, unknown>, env: NodeJS.ProcessEnv): boolean {
  for (const section of KEY_SECTIONS) {
    if (nonEmpty(asRecord(config[section])?.key)) return true;
  }
  const opencode = asRecord(config.opencodeGo);
  if (nonEmpty(opencode?.apiKey)) return true;
  if (Object.values(asRecord(opencode?.providerKeys) ?? {}).some(nonEmpty)) return true;
  return KEY_ENV.some((name) => nonEmpty(env[name]));
}

/** A custom endpoint brings its own credential, and driver configuration (a CLI, a URL) is setup done for that
 * instance; a bare on/off switch is not. */
function instanceConfigured(instances: Record<string, unknown>): boolean {
  return Object.values(instances).some((entry) => {
    const instance = asRecord(entry);
    if (instance === null || instance.hidden === true || instance.enabled === false) return false;
    if (instance.access === "custom") return true;
    return Object.keys(asRecord(instance.config) ?? {}).length > 0;
  });
}

export function providerCheck(options: { env?: NodeJS.ProcessEnv } = {}): DoctorCheck {
  const env = options.env ?? process.env;
  return {
    id: "provider",
    title: "Default AI",
    looksAt: "config.json",
    check(ctx) {
      const read = readConfig(ctx.dataDir);
      if (read.state === "missing") return { status: "ok", summary: "Not there yet." };
      if (read.state !== "ok") {
        return { status: "problem",
          summary: "config.json cannot be understood, so no AI can be read from it.",
          instruction: "Fix the settings file first — the Settings file check says how — then run the check again." };
      }
      const instances = asRecord(read.config.instances) ?? {};
      const saved = savedDefault(read.config, instances);
      if (saved) return { status: "ok", summary: `Default model is ${saved.instanceId} / ${saved.model}.` };
      if (keyConfigured(read.config, env)) return { status: "ok", summary: "A provider key is set, so the app can pick a default model from it." };
      if (instanceConfigured(instances)) return { status: "ok", summary: "An AI instance is configured." };
      return { status: "problem",
        summary: "No AI is configured: no default model, no provider key and no custom endpoint.",
        instruction: CONNECT };
    },
  };
}
