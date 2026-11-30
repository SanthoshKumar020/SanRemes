import { describe, expect, it, vi } from "vitest";

import { addCompressionSaving, createCompressionRecorder, HeadroomCompressor, type HeadroomSdkCompress } from "./headroom.ts";

const repeatedJson = JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: i, status: "ok", region: "eu-west-1", retries: 0 })));
const uniqueText = Array.from({ length: 300 }, (_, i) => `record ${i} ${Math.random().toString(36).slice(2)} ${i * 7919}`).join("\n");

function fakeCompress(compressed: string, tokensSaved: number): HeadroomSdkCompress {
  return vi.fn(async () => ({
    messages: [{ role: "tool", content: compressed }],
    tokensBefore: 1000,
    tokensAfter: 1000 - tokensSaved,
    tokensSaved,
    compressed: tokensSaved > 0,
  }));
}

describe("headroom context compression", () => {
  it("compresses repeated JSON and reports the SDK's own saving", async () => {
    const compressed = JSON.stringify([{ id: 0, status: "ok" }]);
    const compressor = new HeadroomCompressor({ compress: fakeCompress(compressed, 800), minChars: 10 });
    const result = await compressor.compressText(repeatedJson);
    expect(result).toMatchObject({ text: compressed, tokensSaved: 800, compressed: true });
  });

  it("passes unique content through intact with zero saved", async () => {
    const calls = vi.fn(async () => ({
      messages: [{ role: "tool", content: uniqueText }],
      tokensBefore: 1000,
      tokensAfter: 1000,
      tokensSaved: 0,
      compressed: false,
    }));
    const compressor = new HeadroomCompressor({ compress: calls, minChars: 10 });
    const result = await compressor.compressText(uniqueText);
    const estimated = Math.ceil(uniqueText.length / 4);
    expect(result).toEqual({ text: uniqueText, tokensBefore: estimated, tokensAfter: estimated, tokensSaved: 0, compressed: false });
    expect(calls).toHaveBeenCalledOnce();
  });

  it("passes the original through when compression returns nothing usable", async () => {
    const compressor = new HeadroomCompressor({
      compress: fakeCompress("", 900),
      minChars: 10,
    });
    const result = await compressor.compressText(repeatedJson);
    expect(result.text).toBe(repeatedJson);
    expect(result.tokensSaved).toBe(0);
    expect(result.compressed).toBe(false);
  });

  it("passes the original through when compression returns a longer text", async () => {
    const compressor = new HeadroomCompressor({
      compress: fakeCompress(`${repeatedJson} padding`,
        10),
      minChars: 10,
    });
    const result = await compressor.compressText(repeatedJson);
    expect(result.text).toBe(repeatedJson);
    expect(result.tokensSaved).toBe(0);
  });

  it("skips short text without calling the SDK", async () => {
    const compress = vi.fn(async () => ({
      messages: [{ role: "tool", content: "x" }],
      tokensBefore: 1,
      tokensAfter: 1,
      tokensSaved: 0,
      compressed: false,
    }));
    const compressor = new HeadroomCompressor({ compress, minChars: 2_000 });
    expect((await compressor.compressText("short")).text).toBe("short");
    expect(compress).not.toHaveBeenCalled();
  });

  it("never fails a turn when the SDK throws, and cools down after", async () => {
    let now = 1_000;
    const compress = vi.fn(async (): Promise<never> => { throw new Error("proxy down"); });
    const compressor = new HeadroomCompressor({ compress, now: () => now, minChars: 10, cooldownMs: 60_000 });
    const first = await compressor.compressText(repeatedJson);
    expect(first.text).toBe(repeatedJson);
    expect(first.tokensSaved).toBe(0);
    expect(compress).toHaveBeenCalledOnce();
    now += 1_000;
    await compressor.compressText(repeatedJson);
    expect(compress).toHaveBeenCalledOnce();
    now += 60_000;
    await compressor.compressText(repeatedJson);
    expect(compress).toHaveBeenCalledTimes(2);
  });

  it("records a saving into the thread's usage without adding a turn", () => {
    const usage = { input: 100, output: 50, costUsd: null, turns: 2 };
    const taskByThread = vi.fn(() => ({ usage }));
    const patchTask = vi.fn();
    const record = createCompressionRecorder({ taskByThread, patchTask } as never);
    record({ botId: "bot", threadId: "thread", tokensSaved: 300 });
    expect(patchTask).toHaveBeenCalledWith("bot", "thread", {
      usage: { input: 100, output: 50, costUsd: null, turns: 2, tokensSaved: 300 },
    });
    expect(addCompressionSaving({ ...usage, tokensSaved: 300 }, 200)).toMatchObject({ tokensSaved: 500, turns: 2 });
    expect(addCompressionSaving(usage, 200)).toMatchObject({ tokensSaved: 200, turns: 2 });
    record({ botId: "bot", threadId: "thread", tokensSaved: 0 });
    expect(patchTask).toHaveBeenCalledOnce();
  });
});
