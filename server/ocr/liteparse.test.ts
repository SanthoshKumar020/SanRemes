import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { chunkDocument } from "../rag-chunk.ts";
import {
  __resetLiteParseForTests,
  documentParsingStatus,
  liteParseBackendFor,
  ocriaModelStatus,
  parseDocumentWithLiteParse,
  resolveLiteParseBackend,
  tryLiteParseDocument,
  type LiteParseBackend,
} from "./liteparse.ts";

const fixtures = (name: string) => new URL(`./fixtures/${name}`, import.meta.url).pathname;

const failingLoad = () => Promise.reject(new Error("no native module"));

describe("parseDocumentWithLiteParse", () => {
  beforeEach(() => __resetLiteParseForTests());
  afterEach(() => __resetLiteParseForTests());

  it("parses a born-digital PDF to Markdown with headings", async () => {
    const result = await parseDocumentWithLiteParse(readFileSync(fixtures("hello.pdf")), { backend: "tesseract" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.backend).toBe("tesseract");
      expect(result.text).toContain("HELLO PDF");
      expect(result.pages).toBe(1);
    }
  });

  it("returns empty text, not a failure, for a blank page", async () => {
    const result = await parseDocumentWithLiteParse(readFileSync(fixtures("blank.pdf")), { backend: "tesseract" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.text).toBe("");
  });

  it("reports unavailable instead of throwing when the native module cannot load", async () => {
    const result = await parseDocumentWithLiteParse(Buffer.from("x"), { backend: "tesseract", load: failingLoad });
    expect(result).toEqual({ ok: false, reason: "liteparse-unavailable" });
  });

  it("falls back to Tesseract when OCRia is asked for but its weights are absent", async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "liteparse-empty-"));
    const previous = process.env.LITEPARSE_MODEL_DIR;
    process.env.LITEPARSE_MODEL_DIR = emptyDir;
    try {
      const result = await parseDocumentWithLiteParse(readFileSync(fixtures("hello.pdf")), { backend: "ocria-nano" });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.backend).toBe("tesseract");
        expect(result.text).toContain("HELLO PDF");
      }
    } finally {
      if (previous === undefined) delete process.env.LITEPARSE_MODEL_DIR;
      else process.env.LITEPARSE_MODEL_DIR = previous;
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});

describe("tryLiteParseDocument", () => {
  beforeEach(() => __resetLiteParseForTests());
  afterEach(() => __resetLiteParseForTests());

  it("returns null when disabled, so the caller falls back to unpdf", async () => {
    expect(await tryLiteParseDocument(Buffer.from("x"), { backend: null })).toBeNull();
  });

  it("returns null when the native module cannot load", async () => {
    expect(await tryLiteParseDocument(Buffer.from("x"), { backend: "tesseract", load: failingLoad })).toBeNull();
  });
});

describe("liteParseBackendFor and resolveLiteParseBackend", () => {
  it("stays off unless the setting is on", () => {
    expect(liteParseBackendFor({})).toBeNull();
    expect(liteParseBackendFor({ documentParsing: { liteparse: false } })).toBeNull();
  });

  it("uses Tesseract until the OCRia licence is accepted and the weights are present", () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "liteparse-no-models-"));
    const previous = process.env.LITEPARSE_MODEL_DIR;
    process.env.LITEPARSE_MODEL_DIR = emptyDir;
    try {
      expect(liteParseBackendFor({ documentParsing: { liteparse: true } })).toBe("tesseract");
      expect(liteParseBackendFor({ documentParsing: { liteparse: true, ocriaAcceptedAt: "2026-12-06T00:00:00.000Z" } })).toBe("tesseract");
    } finally {
      if (previous === undefined) delete process.env.LITEPARSE_MODEL_DIR;
      else process.env.LITEPARSE_MODEL_DIR = previous;
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it("uses OCRia once accepted and installed", () => {
    const dir = mkdtempSync(join(tmpdir(), "liteparse-models-"));
    const previous = process.env.LITEPARSE_MODEL_DIR;
    process.env.LITEPARSE_MODEL_DIR = dir;
    try {
      mkdirSync(join(dir, "ocria-nano"), { recursive: true });
      writeFileSync(join(dir, "ocria-nano", "manifest.json"), JSON.stringify({ version: "1.0.1" }));
      expect(ocriaModelStatus()).toMatchObject({ installed: true, version: "1.0.1" });
      expect(liteParseBackendFor({ documentParsing: { liteparse: true, ocriaAcceptedAt: "2026-12-06T00:00:00.000Z" } })).toBe("ocria-nano");
    } finally {
      if (previous === undefined) delete process.env.LITEPARSE_MODEL_DIR;
      else process.env.LITEPARSE_MODEL_DIR = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("lets an explicit backend or off switch win over the setting", () => {
    const cfg = { documentParsing: { liteparse: true } };
    expect(resolveLiteParseBackend({ backend: "ocria-nano" as LiteParseBackend }, cfg)).toBe("ocria-nano");
    expect(resolveLiteParseBackend({ liteparse: false }, cfg)).toBeNull();
    expect(resolveLiteParseBackend({ liteparse: true }, {})).toBe("tesseract");
    expect(resolveLiteParseBackend({}, {})).toBeNull();
  });
});

describe("ocriaModelStatus and documentParsingStatus", () => {
  it("reports absent for an empty model directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "liteparse-absent-"));
    const previous = process.env.LITEPARSE_MODEL_DIR;
    process.env.LITEPARSE_MODEL_DIR = dir;
    try {
      expect(ocriaModelStatus()).toEqual({ installed: false });
      expect(documentParsingStatus({})).toMatchObject({ enabled: false, ocriaAccepted: false, ocriaInstalled: false });
    } finally {
      if (previous === undefined) delete process.env.LITEPARSE_MODEL_DIR;
      else process.env.LITEPARSE_MODEL_DIR = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads the installed version from the model manifest", () => {
    const dir = mkdtempSync(join(tmpdir(), "liteparse-present-"));
    try {
      mkdirSync(join(dir, "ocria-nano"), { recursive: true });
      writeFileSync(join(dir, "ocria-nano", "manifest.json"), JSON.stringify({ version: "1.0.1" }));
      writeFileSync(join(dir, "ocria-nano", "det.onnx"), Buffer.alloc(12));
      const status = ocriaModelStatus({ ...process.env, LITEPARSE_MODEL_DIR: dir });
      expect(status.installed).toBe(true);
      expect(status.version).toBe("1.0.1");
      expect(status.sizeBytes).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("LiteParse Markdown into the RAG chunker", () => {
  it("keeps table headings as chunk headings", () => {
    const markdown = "# Compensation Breakup\n\n| Component | Annual |\n|---|---|\n| Basic Pay | 1,80,000 |\n\n## Skills Matrix\n\n| SQL | Advanced |\n";
    const chunks = chunkDocument({ source: "document/test.md", kind: "document", text: markdown });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.some((chunk) => chunk.heading === "Compensation Breakup")).toBe(true);
    expect(chunks.some((chunk) => chunk.heading === "Compensation Breakup > Skills Matrix")).toBe(true);
    expect(chunks.some((chunk) => chunk.text.includes("Basic Pay"))).toBe(true);
  });
});
