import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { readDocumentDocuments, saveParsedDocument } from "./rag-documents.ts";

describe("parsed documents store", () => {
  it("round-trips Markdown as a document-kind RAG source", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "rag-documents-"));
    try {
      const path = saveParsedDocument("Offer CTC.pdf", "# Compensation Breakup\n\n| Basic Pay | 1,80,000 |", { dataDir });
      expect(path).not.toBeNull();
      const docs = readDocumentDocuments(dataDir);
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ kind: "document", source: expect.stringContaining("document/") });
      expect(docs[0]!.text).toContain("Basic Pay");
      expect(docs[0]!.title).toContain("offer ctc");
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it("returns nothing for an empty store and refuses blank text", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "rag-documents-empty-"));
    try {
      expect(readDocumentDocuments(dataDir)).toEqual([]);
      expect(saveParsedDocument("Blank.pdf", "   ", { dataDir })).toBeNull();
      expect(readDocumentDocuments(dataDir)).toEqual([]);
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
