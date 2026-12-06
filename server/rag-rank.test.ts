import { describe, expect, it } from "vitest";

import { bm25TermScore, rankRagChunks, recencyFactor, tokenizeRag, RAG_RECENCY_FLOOR } from "./rag-rank.ts";
import type { RagChunk } from "./rag-chunk.ts";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const DAY = 86_400_000;

function chunk(text: string, extra: Partial<RagChunk> = {}): RagChunk {
  return { source: "MEMORY.md", kind: "memory", heading: "", text, ...extra };
}

describe("tokenizeRag", () => {
  it("lowercases, drops stop words and one-letter tokens, keeps repeats for term frequency", () => {
    expect(tokenizeRag("The Acme invoice, the Acme invoice!")).toEqual(["acme", "invoice", "acme", "invoice"]);
  });
});

describe("bm25TermScore", () => {
  it("scores zero for a term the document never uses", () => {
    expect(bm25TermScore(0, 10, 10, 1, 10)).toBe(0);
  });

  it("rises with term frequency and falls with document length", () => {
    const short = bm25TermScore(3, 5, 10, 1, 10);
    const rare = bm25TermScore(1, 5, 10, 1, 10);
    const long = bm25TermScore(3, 50, 10, 1, 10);
    expect(short).toBeGreaterThan(rare);
    expect(short).toBeGreaterThan(long);
  });
});

describe("recencyFactor", () => {
  it("is 1 for a fresh or undated chunk and tends to the floor, never below it", () => {
    expect(recencyFactor(NOW, NOW)).toBe(1);
    expect(recencyFactor(undefined, NOW)).toBe(1);
    expect(recencyFactor(NOW - 30 * DAY, NOW)).toBeCloseTo(0.75, 10);
    expect(recencyFactor(NOW - 300 * DAY, NOW)).toBeGreaterThanOrEqual(RAG_RECENCY_FLOOR);
    expect(recencyFactor(NOW - 300 * DAY, NOW)).toBeLessThan(0.51);
  });
});

describe("rankRagChunks", () => {
  it("returns nothing when nothing matches", () => {
    expect(rankRagChunks([chunk("Acme pays monthly.")], "zebra migration", { now: NOW })).toEqual([]);
    expect(rankRagChunks([chunk("Acme pays monthly.")], "the and of", { now: NOW })).toEqual([]);
  });

  it("ranks the chunk using the query terms first", () => {
    const chunks = [
      chunk("Trains over flights for travel."),
      chunk("Acme pays monthly, invoice to Priya."),
      chunk("The invoice run finishes Friday."),
    ];
    const ranked = rankRagChunks(chunks, "Acme invoice Priya", { now: NOW });
    expect(ranked[0]!.text).toContain("Acme pays monthly");
    const scores = ranked.map((entry) => entry.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("a repeated term in the query counts once, and a repeated term in a chunk counts more", () => {
    const once = rankRagChunks([chunk("invoice invoice invoice")], "invoice", { now: NOW });
    const single = rankRagChunks([chunk("invoice")], "invoice", { now: NOW });
    expect(once[0]!.bm25).toBeGreaterThan(single[0]!.bm25);
  });

  it("recency breaks the tie between two chunks that match equally", () => {
    const old = chunk("Acme pays monthly, filed under one.", { at: NOW - 200 * DAY });
    const fresh = chunk("Acme pays monthly, filed under two.", { at: NOW });
    const ranked = rankRagChunks([old, fresh], "Acme monthly", { now: NOW });
    expect(ranked).toHaveLength(2);
    expect(ranked[0]!.bm25).toBeCloseTo(ranked[1]!.bm25, 10);
    expect(ranked[0]!.at).toBe(NOW);
    expect(ranked[1]!.at).toBe(NOW - 200 * DAY);
  });

  it("a stated note outranks a run journal on the same words", () => {
    const journal = chunk("Acme pays monthly, filed under one.", { kind: "journal", source: "run-journal/1" });
    const note = chunk("Acme pays monthly, filed under two.", { kind: "note", source: "memory/notes.json · about/acme" });
    const ranked = rankRagChunks([journal, note], "Acme monthly", { now: NOW });
    expect(ranked).toHaveLength(2);
    expect(ranked[0]!.bm25).toBeCloseTo(ranked[1]!.bm25, 10);
    expect(ranked[0]!.kind).toBe("note");
  });

  it("dedupes identical chunks, keeping the first", () => {
    const ranked = rankRagChunks(
      [chunk("Acme pays monthly.", { source: "a.md" }), chunk("Acme pays monthly.", { source: "b.md" })],
      "Acme monthly",
      { now: NOW },
    );
    expect(ranked).toHaveLength(1);
    expect(ranked[0]!.source).toBe("a.md");
  });
});
