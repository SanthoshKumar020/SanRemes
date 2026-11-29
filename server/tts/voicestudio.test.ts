import { afterEach, describe, expect, it, vi } from "vitest";

import {
  checkVoiceStudio,
  isLoopbackVoiceStudioUrl,
  transcribeVoiceStudio,
  voiceStudioBaseUrl,
} from "./voicestudio.ts";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("voiceStudioBaseUrl", () => {
  it("keeps a loopback address and falls back to 127.0.0.1:3900 for anything else", () => {
    expect(voiceStudioBaseUrl("http://127.0.0.1:3900/")).toBe("http://127.0.0.1:3900");
    expect(voiceStudioBaseUrl("http://localhost:3910")).toBe("http://localhost:3910");
    expect(voiceStudioBaseUrl("")).toBe("http://127.0.0.1:3900");
    expect(voiceStudioBaseUrl("https://127.0.0.1:3900")).toBe("http://127.0.0.1:3900");
    expect(voiceStudioBaseUrl("http://192.168.1.50:3900")).toBe("http://127.0.0.1:3900");
    expect(voiceStudioBaseUrl("http://example.com:3900")).toBe("http://127.0.0.1:3900");
  });

  it("treats every 127/8 spelling as loopback, and nothing else", () => {
    expect(isLoopbackVoiceStudioUrl("http://127.1:3900")).toBe(true);
    expect(isLoopbackVoiceStudioUrl("http://127.0.0.1:3900")).toBe(true);
    expect(isLoopbackVoiceStudioUrl("http://[::1]:3900")).toBe(true);
    expect(isLoopbackVoiceStudioUrl("http://128.0.0.1:3900")).toBe(false);
    expect(isLoopbackVoiceStudioUrl("not a url")).toBe(false);
  });
});

describe("checkVoiceStudio", () => {
  it("reads the discovery document, then the installed engines", async () => {
    const fetchMock = stubFetch((url) =>
      url.endsWith("/.well-known/voicestudio-speech")
        ? ok({ protocol: "voicestudio.speech.v1" })
        : ok({ data: [{ id: "whisperx" }, { id: "faster-whisper" }] }),
    );
    expect(await checkVoiceStudio("http://127.0.0.1:3900")).toEqual({ reachable: true, models: ["whisperx", "faster-whisper"] });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://127.0.0.1:3900/.well-known/voicestudio-speech",
      "http://127.0.0.1:3900/v1/models",
    ]);
  });

  it("stays reachable when the models list is missing, and says plainly when nothing answers", async () => {
    stubFetch((url) => (url.endsWith("/.well-known/voicestudio-speech") ? ok({}) : new Response("no", { status: 404 })));
    expect(await checkVoiceStudio("http://127.0.0.1:3900")).toEqual({ reachable: true, models: [] });
    stubFetch(() => { throw new TypeError("fetch failed"); });
    const down = await checkVoiceStudio("http://127.0.0.1:3900");
    expect(down.reachable).toBe(false);
    expect(down.error).toMatch(/Start VoiceStudio/);
  });
});

describe("transcribeVoiceStudio", () => {
  it("sends the clip with the configured engine and returns the trimmed text", async () => {
    const fetchMock = stubFetch(() => ok({ text: "  hello there  " }));
    expect(await transcribeVoiceStudio(new Uint8Array([1, 2, 3]), "http://127.0.0.1:3900", "whisperx")).toBe("hello there");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:3900/v1/audio/transcriptions");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("whisperx");
    expect(form.get("response_format")).toBe("json");
    const audio = form.get("file") as File;
    expect(audio.name).toBe("speech.wav");
    expect(audio.size).toBe(3);
  });

  it("uses the first installed engine when none is configured, and omits the field when the lookup fails", async () => {
    const fetchMock = stubFetch((url) =>
      url.endsWith("/v1/models") ? ok({ data: [{ id: "whisperx" }] }) : ok({ text: "hi" }),
    );
    expect(await transcribeVoiceStudio(new Uint8Array([1]), "http://127.0.0.1:3900")).toBe("hi");
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBeInstanceOf(FormData);
    expect(((fetchMock.mock.calls[1][1] as RequestInit).body as FormData).get("model")).toBe("whisperx");

    stubFetch((url) => (url.endsWith("/v1/models") ? new Response("no", { status: 500 }) : ok({ text: "hi" })));
    expect(await transcribeVoiceStudio(new Uint8Array([1]), "http://127.0.0.1:3900")).toBe("hi");
  });

  it("returns empty text when VoiceStudio heard nothing, and explains a licence refusal", async () => {
    stubFetch(() => ok({}));
    expect(await transcribeVoiceStudio(new Uint8Array([1]), "http://127.0.0.1:3900", "whisperx")).toBe("");
    stubFetch(() => ok({ error: "licence not accepted" }, 403));
    await expect(transcribeVoiceStudio(new Uint8Array([1]), "http://127.0.0.1:3900", "whisperx")).rejects.toThrow(
      /accept its model licence/,
    );
  });

  it("says VoiceStudio was unreachable when the request throws", async () => {
    stubFetch(() => { throw new TypeError("fetch failed"); });
    await expect(transcribeVoiceStudio(new Uint8Array([1]), "http://127.0.0.1:3900", "whisperx")).rejects.toThrow(
      "Couldn't reach VoiceStudio",
    );
  });
});
