import { describe, expect, it } from "vitest";
import {
  compressToolResult,
  searchToolResult,
  TOOL_COMPRESSION_MIN_CHARS,
  TOOL_COMPRESSION_PREVIEW_CHARS,
  toolCompressionEnabled,
} from "./tool-result-compress.ts";

const filler = (n: number) => Array.from({ length: n }, (_, i) => `filler line ${i} with nothing to keep`).join("\n");

describe("toolCompressionEnabled", () => {
  it("defaults on, and a 0 or false value turns it off", () => {
    expect(toolCompressionEnabled({})).toBe(true);
    expect(toolCompressionEnabled({ SANREMES_TOOL_COMPRESSION: "0" })).toBe(false);
    expect(toolCompressionEnabled({ SANREMES_TOOL_COMPRESSION: "false" })).toBe(false);
    expect(toolCompressionEnabled({ SANREMES_TOOL_COMPRESSION: "1" })).toBe(true);
  });
});

describe("compressToolResult", () => {
  it("passes small results through byte-identical", () => {
    const text = "small result\nwith two lines";
    const out = compressToolResult(text);
    expect(out.text).toBe(text);
    expect(out.compressed).toBe(false);
    expect(out.tokensSaved).toBe(0);
  });

  it("passes a single-line result through as a plain head cut, never inventing facts", () => {
    const text = "x".repeat(30_000);
    const out = compressToolResult(text);
    expect(out.compressed).toBe(false);
    expect(out.text.length).toBeLessThanOrEqual(TOOL_COMPRESSION_PREVIEW_CHARS);
    expect(out.headChars).toBe(out.text.length);
  });

  it("keeps an error line from the middle and totals from the tail in the preview", () => {
    const middle = "ERROR: build failed at step 41: missing module 'acme-auth' (exit code 3)";
    const tail = "Tests: 41 passed, 3 failed, 2 skipped. Total: 46.";
    const text = `${filler(300)}\n${middle}\n${filler(200)}\n${tail}\n${filler(200)}`;
    expect(text.length).toBeGreaterThan(TOOL_COMPRESSION_MIN_CHARS);
    const out = compressToolResult(text);
    expect(out.compressed).toBe(true);
    expect(out.text).toContain(middle);
    expect(out.text).toContain(tail);
    expect(out.text.length).toBeLessThanOrEqual(TOOL_COMPRESSION_PREVIEW_CHARS + 200);
    expect(out.factLines).toBeGreaterThan(0);
    expect(out.tokensAfter).toBeLessThan(out.tokensBefore);
    expect(out.headChars).toBeGreaterThan(0);
    expect(out.headChars).toBeLessThan(TOOL_COMPRESSION_PREVIEW_CHARS);
  });

  it("keeps identifiers and file paths the model needs to act on", () => {
    const idLine = "deployment id 3f8a2c1e-9b4d-4e6a-8c2f-1a5d9e7b3c0a failed to start";
    const pathLine = "see server/drivers/agents-call.ts for the failing call";
    const text = `${filler(300)}\n${idLine}\n${filler(200)}\n${pathLine}\n${filler(200)}`;
    const out = compressToolResult(text);
    expect(out.compressed).toBe(true);
    expect(out.text).toContain(idLine);
    expect(out.text).toContain(pathLine);
  });

  it("is deterministic: the same input compresses to the same output", () => {
    const text = `${filler(30)}\nERROR: something broke here\n${filler(700)}\nTotal: 12 passed.\n${filler(30)}`;
    expect(compressToolResult(text).text).toBe(compressToolResult(text).text);
  });

  it("does not compress when disabled, even above the threshold", () => {
    const text = `${filler(30)}\nERROR: something broke here\n${filler(700)}`;
    const out = compressToolResult(text, { enabled: false });
    expect(out.compressed).toBe(false);
    expect(out.text).toBe(text);
  });

  it("caps the fact section: a flood of error lines stays inside the preview budget", () => {
    const flood = Array.from({ length: 2_000 }, (_, i) => `ERROR: failure ${i} in worker pool`).join("\n");
    const text = `${filler(10)}\n${flood}\n${filler(10)}`;
    const out = compressToolResult(text);
    expect(out.compressed).toBe(true);
    expect(out.text.length).toBeLessThanOrEqual(TOOL_COMPRESSION_PREVIEW_CHARS + 200);
  });

  it("deduplicates repeated identical fact lines", () => {
    const repeated = "ERROR: connection reset by peer";
    const text = `${filler(350)}\n${Array.from({ length: 50 }, () => repeated).join("\n")}\n${filler(350)}`;
    const out = compressToolResult(text);
    expect(out.compressed).toBe(true);
    expect(out.text.split("\n").filter((line) => line === repeated)).toHaveLength(1);
  });
});

describe("searchToolResult", () => {
  const text = ["alpha one", "beta error line", "gamma two", "beta second hit", "delta three"].join("\n");

  it("finds matching lines with numbers and context", () => {
    const out = searchToolResult(text, "beta");
    expect(out.totalMatches).toBe(2);
    expect(out.shown).toBe(2);
    expect(out.matches[0]).toEqual({ line: 2, text: "beta error line", before: "alpha one", after: "gamma two" });
    expect(out.matches[1]!.line).toBe(4);
  });

  it("matches case-insensitively and reports no match plainly", () => {
    expect(searchToolResult(text, "BETA").totalMatches).toBe(2);
    expect(searchToolResult(text, "zzz")).toEqual({ matches: [], totalMatches: 0, shown: 0 });
  });

  it("rejects an empty or over-long query without scanning", () => {
    expect(searchToolResult(text, "  ")).toEqual({ matches: [], totalMatches: 0, shown: 0 });
    expect(searchToolResult(text, "x".repeat(201))).toEqual({ matches: [], totalMatches: 0, shown: 0 });
  });

  it("caps shown matches but still reports the total", () => {
    const many = Array.from({ length: 50 }, (_, i) => `hit ${i}`).join("\n");
    const out = searchToolResult(many, "hit");
    expect(out.totalMatches).toBe(50);
    expect(out.shown).toBe(20);
  });
});
