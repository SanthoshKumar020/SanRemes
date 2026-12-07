import { describe, expect, it } from "vitest";

import { buildRagContext, createRagIndex, ragPassages, searchRagIndex } from "./rag.ts";
import { buildRecall } from "./recall.ts";
import type { RagDocument } from "./rag-sources.ts";
import { writeMemoryTopic } from "./workspace.ts";

const readers = {
  memoryFiles: () => [
    { source: "MEMORY.md", kind: "memory" as const, title: "MEMORY.md", text: "# Clients\n\nAcme pays monthly. Invoices go to Priya.\n\n# Travel\n\nTrains over flights." },
    { source: "memory/clients.md", kind: "memory" as const, title: "clients.md", text: "Acme is the biggest client. The contact is Priya." },
  ],
  notes: () => [
    { source: "memory/notes.json · about/acme", kind: "note" as const, title: "about/acme", text: "Acme renewed for another year." },
  ],
  skills: () => [],
  journals: () => [
    { source: "run-journal/j1", kind: "journal" as const, title: "Monthly invoice run", text: "Run: Monthly invoice run\nOutcome: completed\n- Ran the invoice batch (Bash) — ran", at: Date.parse("2026-12-05T10:00:00Z") },
  ],
};

describe("createRagIndex / searchRagIndex", () => {
  it("chunks documents and ranks the matching chunk first", () => {
    const docs: RagDocument[] = [
      { source: "a.md", kind: "memory", title: "a", text: "Trains over flights for travel." },
      { source: "b.md", kind: "memory", title: "b", text: "Acme pays monthly, invoice to Priya." },
    ];
    const hits = searchRagIndex(createRagIndex(docs), "Acme invoice Priya");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.source).toBe("b.md");
    expect(hits[0]!.score).toBeGreaterThan(0);
  });

  it("caps hits at the limit", () => {
    const docs: RagDocument[] = Array.from({ length: 12 }, (_, i) => ({
      source: `doc-${i}.md`,
      kind: "memory" as const,
      title: `doc-${i}`,
      text: `Acme note number ${i}.`,
    }));
    expect(searchRagIndex(createRagIndex(docs), "Acme", { limit: 3 })).toHaveLength(3);
  });
});

describe("ragPassages", () => {
  it("labels a passage with its source and section", () => {
    const passages = ragPassages("bot", "who do Acme invoices go to", { readers });
    expect(passages.length).toBeGreaterThan(0);
    expect(passages[0]!.label).toContain("MEMORY.md");
    expect(passages[0]!.label).toContain("Clients");
    expect(passages[0]!.snippet).toContain("Priya");
  });

  it("finds a run journal by the run it describes", () => {
    const passages = ragPassages("bot", "monthly invoice batch run", { readers });
    expect(passages.some((passage) => passage.label.startsWith("run-journal/j1"))).toBe(true);
  });

  it("returns nothing for a message too short to search", () => {
    expect(ragPassages("bot", "hi", { readers })).toEqual([]);
  });
});

describe("buildRagContext", () => {
  it("renders a numbered, cited block inside the token budget", () => {
    const result = buildRagContext("bot", "who do Acme invoices go to", { readers, tokenBudget: 1_500 });
    expect(result).not.toBeNull();
    expect(result!.text).toContain("[1]");
    expect(result!.text).toContain("Priya");
    expect(result!.tokens).toBeLessThanOrEqual(1_500);
    expect(result!.citations[0]!.label).toContain("MEMORY.md");
  });

  it("a tiny budget still returns a result or null, never an over-budget block", () => {
    const result = buildRagContext("bot", "who do Acme invoices go to", { readers, tokenBudget: 10 });
    if (result) expect(result.tokens).toBeLessThanOrEqual(10);
  });

  it("returns null when nothing matches", () => {
    expect(buildRagContext("bot", "zebra migration patterns", { readers })).toBeNull();
  });
});

describe("buildRecall with RAG passages", () => {
  it("merges RAG chunks into the same numbered, token-budgeted recall block", () => {
    const botId = `rag-recall-bot-${process.pid}`;
    writeMemoryTopic(botId, "clients.md", "Acme is the biggest client. The contact is Priya.\n");
    const result = buildRecall(
      { botId, message: "who do Acme invoices go to", threadIds: [], label: () => "", author: () => "" },
      { tokenBudget: 1_500, extraPassages: ragPassages(botId, "who do Acme invoices go to", { readers }) },
    );
    expect(result).not.toBeNull();
    expect(result!.text).toContain("Priya");
    expect(result!.tokens).toBeLessThanOrEqual(1_500);
    const numbers = [...result!.text.matchAll(/^\[(\d+)\] /gm)].map((match) => Number(match[1]));
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});
