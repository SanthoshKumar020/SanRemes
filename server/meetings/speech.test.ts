import { describe, expect, it, vi } from "vitest";
import { GROQ_API, OPENAI_API, speechSource } from "./speech.ts";

const ALL_KEYS = { groq: { key: "gsk_groq" }, openai: { key: "sk-openai" } };

describe("which speech-to-text a meeting uses", () => {
  it("uses the person's own keys: Groq, then OpenAI, then Whisper on the computer", () => {
    expect(speechSource(ALL_KEYS, {}, fetch)).toMatchObject({ kind: "chunks", provider: "groq" });
    expect(speechSource({ openai: ALL_KEYS.openai }, {}, fetch)).toMatchObject({ kind: "chunks", provider: "openai" });
    expect(speechSource({}, {}, fetch).kind).toBe("whisper");
  });

  it("uses Whisper on the computer when the person asks for it", () => {
    expect(speechSource(ALL_KEYS, { local: true }, fetch).kind).toBe("whisper");
  });

  it("transcribes with Groq or OpenAI from this server, words in milliseconds, segments when there are no words", async () => {
    const calls: Array<{ url: string; auth: string | null; form: FormData }> = [];
    const answers = [
      { words: [{ word: " We", start: 0.1, end: 0.3 }, { word: "launch.", start: 0.3, end: 0.9 }], text: "We launch." },
      { segments: [{ text: " Fine by me.", start: 1.2, end: 2 }], text: "Fine by me." },
    ];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), auth: new Headers(init?.headers).get("authorization"), form: init?.body as FormData });
      return Response.json(answers.shift());
    }) as unknown as typeof fetch;
    const groq = speechSource({ groq: { key: "gsk_groq" } }, {}, fetchImpl);
    const openai = speechSource({ openai: { key: "sk-openai" } }, {}, fetchImpl);
    if (groq.kind !== "chunks" || openai.kind !== "chunks") throw new Error("expected chunks");
    expect(await groq.transcribe(Buffer.from("OggS"))).toEqual([{ w: "We", s: 100, e: 300 }, { w: "launch.", s: 300, e: 900 }]);
    expect(await openai.transcribe(Buffer.from("OggS"))).toEqual([{ w: "Fine by me.", s: 1_200, e: 2_000 }]);
    expect(calls.map((call) => [call.url, call.auth, call.form.get("model")])).toEqual([
      [`${GROQ_API}/audio/transcriptions`, "Bearer gsk_groq", "whisper-large-v3-turbo"],
      [`${OPENAI_API}/audio/transcriptions`, "Bearer sk-openai", "whisper-1"],
    ]);
    expect(calls[0]!.form.getAll("timestamp_granularities[]")).toEqual(["word", "segment"]);
    const refused = speechSource({ groq: { key: "gsk_bad", url: "https://groq.example.test/openai/v1/" } }, {},
      (async () => Response.json({ error: { message: "Invalid API Key" } }, { status: 401 })) as unknown as typeof fetch);
    if (refused.kind !== "chunks") throw new Error("expected chunks");
    await expect(refused.transcribe(Buffer.from("x"))).rejects.toThrow("Groq refused the transcription request with the key in Settings (401). Invalid API Key");
  });
});
