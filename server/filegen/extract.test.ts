import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { generateDocument } from "./docx.ts";
import { extractDocumentText, EXTRACT_MAX_BYTES, resolveExtractPath } from "./extract.ts";
import { generatePdf } from "./pdf.ts";
import { generatePresentation } from "./pptx.ts";
import { runFilegenTool, type FilegenContext } from "./tools.ts";
import { FilegenFailure } from "./types.ts";

const DOC = {
  title: "Quarterly Report",
  blocks: [
    { type: "heading" as const, level: 1 as const, text: "Overview" },
    { type: "paragraph" as const, text: "Revenue grew across all three quarters." },
    { type: "bullets" as const, items: ["Revenue up 12%", "Churn down to 3%"] },
  ],
};

const DECK = {
  title: "Quarterly Review",
  slides: [
    { title: "Highlights", bullets: ["Revenue up 12%", "Churn down to 3%"] },
    { title: "Next steps", body: "Ship the new pricing page." },
  ],
};

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function context(): { ctx: FilegenContext; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-extract-"));
  dirs.push(dir);
  return { ctx: { exportRoots: () => [dir], signal: new AbortController().signal }, dir };
}

describe("extractDocumentText", () => {
  it("reads the text back out of a generated .docx", async () => {
    const bytes = await generateDocument(DOC);
    const result = await extractDocumentText(bytes, "report.docx");
    expect(result.kind).toBe("docx");
    expect(result.text).toContain("Overview");
    expect(result.text).toContain("Revenue grew across all three quarters.");
    expect(result.text).toContain("Revenue up 12%");
  });

  it("reads the text back out of a generated .pdf", async () => {
    const bytes = await generatePdf(DOC);
    const result = await extractDocumentText(bytes, "report.pdf");
    expect(result.kind).toBe("pdf");
    expect(result.pages).toBeGreaterThanOrEqual(1);
    expect(result.text).toContain("Overview");
    expect(result.text).toContain("Revenue grew across all three quarters.");
  });

  it("reads the text back out of a generated .pptx, slide by slide", async () => {
    const bytes = await generatePresentation(DECK);
    const result = await extractDocumentText(bytes, "review.pptx");
    expect(result.kind).toBe("pptx");
    expect(result.pages).toBe(3);
    expect(result.text).toContain("Highlights");
    expect(result.text).toContain("Revenue up 12%");
    expect(result.text).toContain("Ship the new pricing page.");
  });

  it("refuses an unsupported format, an empty file and an oversize file", async () => {
    await expect(extractDocumentText(Buffer.from("text"), "notes.txt")).rejects.toThrow(FilegenFailure);
    await expect(extractDocumentText(Buffer.alloc(0), "empty.pdf")).rejects.toThrow("empty");
    await expect(extractDocumentText(Buffer.alloc(EXTRACT_MAX_BYTES + 1), "big.pdf")).rejects.toThrow("too large");
  });
});

describe("resolveExtractPath", () => {
  it("resolves a relative path inside the root and refuses one outside it", () => {
    const { dir } = context();
    writeFileSync(join(dir, "report.pdf"), "fake pdf");
    expect(resolveExtractPath([dir], "report.pdf")).toBe(join(dir, "report.pdf"));
    expect(() => resolveExtractPath([dir], "../outside.pdf")).toThrow("outside the folders");
    expect(() => resolveExtractPath([dir], "/etc/passwd")).toThrow("outside the folders");
  });

  it("refuses a path that does not exist", () => {
    const { dir } = context();
    expect(() => resolveExtractPath([dir], "missing.pdf")).toThrow("could not be read");
  });
});

describe("filegen_extract_text tool", () => {
  it("reads a file the bot generated, through the tool", async () => {
    const { ctx } = context();
    const written = await runFilegenTool(ctx, "filegen_document", DOC);
    expect(written.isError).toBeUndefined();
    const path = (written.structuredContent as { path: string }).path;
    const result = await runFilegenTool(ctx, "filegen_extract_text", { path });
    expect(result.isError).toBeUndefined();
    const content = result.structuredContent as { kind: string; text: string; path: string };
    expect(content.kind).toBe("docx");
    expect(content.path).toBe(path);
    expect(content.text).toContain("Revenue grew across all three quarters.");
  });

  it("refuses a file outside the export roots", async () => {
    const { ctx } = context();
    const result = await runFilegenTool(ctx, "filegen_extract_text", { path: "/etc/passwd" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("outside the folders");
  });
});
