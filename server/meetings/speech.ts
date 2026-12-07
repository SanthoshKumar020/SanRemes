// Speech-to-text for a meeting. Security invariant: no provider key ever reaches the cloud computer.
// Groq or OpenAI transcribe chunks of audio sent back here, or local Whisper runs on the computer.
export const GROQ_API = "https://api.groq.com/openai/v1";
export const OPENAI_API = "https://api.openai.com/v1";
const GROQ_MODEL = "whisper-large-v3-turbo";
const OPENAI_MODEL = "whisper-1";

/** One transcribed word, in milliseconds from the start of the audio it came from. */
export interface HeardWord { w: string; s: number; e: number }

export type SpeechSource =
  | { kind: "chunks"; provider: "groq" | "openai"; transcribe(audio: Buffer, signal?: AbortSignal): Promise<HeardWord[]> }
  | { kind: "whisper" };

export interface SpeechKeys {
  groq?: { key?: string; url?: string };
  openai?: { key?: string };
}

export class SpeechRefusal extends Error {}

export function speechSource(keys: SpeechKeys, options: { local?: boolean } = {}, fetchImpl: typeof fetch = fetch): SpeechSource {
  if (options.local) return { kind: "whisper" };
  const own = (value: string | undefined) => value?.trim() || undefined;
  const groq = own(keys.groq?.key);
  if (groq) return { kind: "chunks", provider: "groq", transcribe: (audio, signal) => transcribe(own(keys.groq?.url) ?? GROQ_API, groq, GROQ_MODEL, "Groq", audio, fetchImpl, signal) };
  const openai = own(keys.openai?.key);
  if (openai) return { kind: "chunks", provider: "openai", transcribe: (audio, signal) => transcribe(OPENAI_API, openai, OPENAI_MODEL, "OpenAI", audio, fetchImpl, signal) };
  return { kind: "whisper" };
}

async function transcribe(api: string, key: string, model: string, name: string, audio: Buffer, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<HeardWord[]> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/ogg" }), "speech.ogg");
  form.append("model", model);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  const response = await fetchImpl(`${api.replace(/\/+$/, "")}/audio/transcriptions`, {
    method: "POST", redirect: "error", headers: { authorization: `Bearer ${key}` }, body: form, signal: signal ?? AbortSignal.timeout(60_000),
  });
  const body = await response.json().catch(() => null) as { words?: unknown; segments?: unknown; text?: unknown; error?: { message?: unknown } } | null;
  if (!response.ok) {
    const said = typeof body?.error?.message === "string" ? ` ${body.error.message.slice(0, 200)}` : "";
    throw new SpeechRefusal(`${name} refused the transcription request with the key in Settings (${response.status}).${said}`);
  }
  const ms = (value: unknown) => Math.max(0, Math.round(Number(value) * 1000) || 0);
  const words = Array.isArray(body?.words) ? body.words.flatMap((w: any) => typeof w?.word === "string" && w.word.trim() ? [{ w: w.word.trim(), s: ms(w.start), e: ms(w.end) }] : []) : [];
  if (words.length) return words;
  const segments = Array.isArray(body?.segments) ? body.segments.flatMap((s: any) => typeof s?.text === "string" && s.text.trim() ? [{ w: s.text.trim(), s: ms(s.start), e: ms(s.end) }] : []) : [];
  if (segments.length) return segments;
  return typeof body?.text === "string" && body.text.trim() ? [{ w: body.text.trim(), s: 0, e: 0 }] : [];
}
