import { describe, expect, it } from "vitest";

import { chunkDocument, RAG_CHUNK_MAX_CHARS, RAG_CHUNK_TARGET_CHARS, type RagChunkInput } from "./rag-chunk.ts";

function doc(text: string, extra: Partial<RagChunkInput> = {}): RagChunkInput {
  return { source: "MEMORY.md", kind: "memory", text, ...extra };
}

describe("chunkDocument", () => {
  it("returns no chunks for an empty document", () => {
    expect(chunkDocument(doc(""))).toEqual([]);
    expect(chunkDocument(doc("   \n\n  "))).toEqual([]);
  });

  it("splits at headings and keeps the heading path on each chunk", () => {
    const chunks = chunkDocument(doc("# Clients\n\nAcme pays monthly.\n\n## Acme\n\nInvoices go to Priya.\n\n# Travel\n\nTrains over flights."));
    expect(chunks.map((chunk) => chunk.heading)).toEqual(["Clients", "Clients > Acme", "Travel"]);
    expect(chunks[1]!.text).toContain("Invoices go to Priya");
  });

  it("keeps one chunk per small section, so the heading names what matched", () => {
    const text = ["# A", "", "Alpha.", "", "# B", "", "Beta.", "", "# C", "", "Gamma."].join("\n");
    const chunks = chunkDocument(doc(text));
    expect(chunks.map((chunk) => chunk.heading)).toEqual(["A", "B", "C"]);
    expect(chunks.map((chunk) => chunk.text)).toEqual(["Alpha.", "Beta.", "Gamma."]);
  });

  it("never splits inside a fenced code block", () => {
    const fence = "```python\nprint('one')\nprint('two')\n```";
    const chunks = chunkDocument(doc(`# Notes\n\n${fence}\n\nAfter the fence.`));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text).toContain("print('one')\nprint('two')");
  });

  it("a heading inside a fence does not start a section", () => {
    const chunks = chunkDocument(doc("# Notes\n\n```\n# Not a heading\n```\n\nBody."));
    expect(chunks.map((chunk) => chunk.heading)).toEqual(["Notes"]);
  });

  it("splits an oversized section at sentence boundaries, within the cap", () => {
    const sentence = "The invoice run finishes on Friday and Priya reviews it before it goes out. ";
    const chunks = chunkDocument(doc(`# Log\n\n${sentence.repeat(40)}`));
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.text.length).toBeLessThanOrEqual(RAG_CHUNK_MAX_CHARS);
    expect(chunks.map((chunk) => chunk.text).join(" ")).toContain("Priya reviews it");
  });

  it("strips a YAML frontmatter block before chunking", () => {
    const chunks = chunkDocument(doc("---\ntitle: Clients\ndescription: Who pays us\n---\n\n# Clients\n\nAcme pays monthly."));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text).not.toContain("title: Clients");
    expect(chunks[0]!.heading).toBe("Clients");
  });

  it("carries the document date onto every chunk", () => {
    const chunks = chunkDocument(doc("# A\n\nAlpha.", { at: 1_700_000_000_000 }));
    expect(chunks[0]!.at).toBe(1_700_000_000_000);
  });

  it("keeps chunks near the target for ordinary prose", () => {
    const para = "The quarterly review covers invoicing, expenses, and the new client onboarding checklist. ";
    const chunks = chunkDocument(doc(`# Review\n\n${para.repeat(12)}`));
    expect(chunks[0]!.text.length).toBeLessThanOrEqual(RAG_CHUNK_TARGET_CHARS);
  });
});
