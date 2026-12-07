// VoiceStudio (debpalash/VoiceStudio, AGPL-3.0) as an optional external local voice engine: SanRemes talks to the
// VoiceStudio the person already runs, on loopback, over its OpenAI-compatible audio API. No VoiceStudio code is
// embedded or vendored here. Verified against the project's own docs (docs/speech-platform.md, docs/mcp.md, main,
// 2026-11-30): discovery at GET /.well-known/voicestudio-speech (also GET /v1/audio/capabilities), batch
// transcription at POST /v1/audio/transcriptions, voices at GET /v1/audio/voices, models at GET /v1/models, MCP at
// POST /mcp/ (trailing slash), and no credential for loopback clients. Assumed, not verified against a running
// backend: the transcription `model` field accepts an installed-engine id from /v1/models, and a JSON reply carries
// the text in `text`; when no model is configured the first id from /v1/models is used, and when that lookup fails
// the field is left out for VoiceStudio's own default engine.
export const VOICESTUDIO_DEFAULT_BASE_URL = "http://127.0.0.1:3900";
const DISCOVERY_TIMEOUT_MS = 5_000;
const TRANSCRIBE_TIMEOUT_MS = 70_000;

/** Loopback only: the base URL may name this machine and nothing else, so a saved address can never point dictation
 * at another host. `127.1` and its siblings are loopback spellings too. */
export function isLoopbackVoiceStudioUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "http:") return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host === "::1" || host === "[::1]") return true;
  const parts = host.split(".");
  return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) < 256);
}

export function voiceStudioBaseUrl(configured?: string): string {
  const value = (configured ?? "").trim();
  return value && isLoopbackVoiceStudioUrl(value) ? value.replace(/\/+$/, "") : VOICESTUDIO_DEFAULT_BASE_URL;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const parsed = (await response.json()) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function failureMessage(status: number, body: Record<string, unknown>): string {
  const detail =
    typeof body.error === "string"
      ? body.error
      : typeof body.message === "string"
        ? body.message
        : typeof body.detail === "string"
          ? body.detail
          : "";
  if (status === 402 || /licen[cs]e/i.test(detail)) {
    return "VoiceStudio refused this request: accept its model licence in VoiceStudio's Model Catalogue first.";
  }
  return detail ? `VoiceStudio could not hear that (${detail})` : "VoiceStudio could not hear that.";
}

export type VoiceStudioStatus = { reachable: boolean; models: string[]; error?: string };

/** Reachability plus the installed engines, from the discovery document when it answers and /v1/models after it. */
export async function checkVoiceStudio(baseUrl: string, fetchFn: FetchFn = fetch): Promise<VoiceStudioStatus> {
  const base = voiceStudioBaseUrl(baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DISCOVERY_TIMEOUT_MS);
  try {
    const discovery = await fetchFn(`${base}/.well-known/voicestudio-speech`, { signal: controller.signal, redirect: "error" });
    if (!discovery.ok) return { reachable: false, models: [], error: `VoiceStudio answered ${discovery.status}.` };
    const modelsResponse = await fetchFn(`${base}/v1/models`, { signal: controller.signal, redirect: "error" });
    if (!modelsResponse.ok) return { reachable: true, models: [] };
    const body = await readJson(modelsResponse);
    const models = Array.isArray(body.data)
      ? body.data.map((entry) => (entry as { id?: unknown }).id).filter((id): id is string => typeof id === "string")
      : [];
    return { reachable: true, models };
  } catch {
    return { reachable: false, models: [], error: "VoiceStudio is not answering there. Start VoiceStudio and try again." };
  } finally {
    clearTimeout(timer);
  }
}

async function defaultModel(base: string, fetchFn: FetchFn, signal: AbortSignal): Promise<string | undefined> {
  try {
    const response = await fetchFn(`${base}/v1/models`, { signal, redirect: "error" });
    if (!response.ok) return undefined;
    const body = await readJson(response);
    const models = Array.isArray(body.data)
      ? body.data.map((entry) => (entry as { id?: unknown }).id).filter((id): id is string => typeof id === "string")
      : [];
    return models[0];
  } catch {
    return undefined;
  }
}

/** One recorded clip, transcribed by the person's own VoiceStudio. The caller keeps the audio: it goes only to the
 * loopback address above, never to a cloud service. */
export async function transcribeVoiceStudio(
  audio: Uint8Array,
  baseUrl: string,
  model?: string,
  signal?: AbortSignal,
  fetchFn: FetchFn = fetch,
): Promise<string> {
  const base = voiceStudioBaseUrl(baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const chosen = model?.trim() || (await defaultModel(base, fetchFn, controller.signal));
    const form = new FormData();
    form.append("file", new Blob([audio as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "speech.wav");
    if (chosen) form.append("model", chosen);
    form.append("response_format", "json");
    const response = await fetchFn(`${base}/v1/audio/transcriptions`, {
      method: "POST",
      body: form,
      signal: controller.signal,
      redirect: "error",
    });
    const body = await readJson(response);
    if (!response.ok) throw new Error(failureMessage(response.status, body));
    return typeof body.text === "string" ? body.text.trim() : "";
  } catch (error) {
    if (signal?.aborted) throw new Error("VoiceStudio transcription was cancelled.");
    if (error instanceof Error && /aborted|abort/i.test(error.message)) throw new Error("VoiceStudio took too long to hear that.");
    if (error instanceof Error && error.message.startsWith("VoiceStudio")) throw error;
    throw new Error("Couldn't reach VoiceStudio to hear you. Start VoiceStudio and try again.");
  } finally {
    signal?.removeEventListener("abort", onAbort);
    clearTimeout(timer);
  }
}
