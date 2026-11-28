/** Documents: markdown parsing, local .docx/.pdf generation, and the
 * extract-edit-regenerate round trips. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { PDFDocument } from "pdf-lib";

import {
  blocksToPlainText,
  docKindFor,
  docxToPdfBytes,
  extractDocxText,
  extractPdfText,
  findDocPaths,
  generateDocxBytes,
  generatePdfBytes,
  markdownToBlocks,
  pdfToDocxBytes,
  textToDocxBytes,
  textToPdfBytes,
} from "./documents";

const SAMPLE = [
  "# Weekly report",
  "",
  "The pipeline ran clean all week.",
  "",
  "- Databricks jobs finished on time",
  "- One Glue retry on Tuesday",
  "",
  "| Job | Runs | Failed |",
  "| --- | --- | --- |",
  "| ingest | 42 | 0 |",
  "| transform | 41 | 1 |",
  "",
  "## Next week",
  "",
  "Add the Kafka source.",
].join("\n");

describe("markdownToBlocks", () => {
  test("headings, paragraphs, bullets and tables parse in order", () => {
    const blocks = markdownToBlocks(SAMPLE);
    assert.equal(blocks[0].type, "heading");
    assert.equal(blocks[0].level, 1);
    assert.equal(blocks[0].text, "Weekly report");
    assert.equal(blocks[1].type, "paragraph");
    assert.equal(blocks[2].type, "bullets");
    assert.equal(blocks[2].items?.length, 2);
    assert.equal(blocks[3].type, "table");
    assert.deepEqual(blocks[3].headers, ["Job", "Runs", "Failed"]);
    assert.equal(blocks[3].rows?.length, 2);
    assert.equal(blocks[4].type, "heading");
    assert.equal(blocks[4].level, 2);
  });
  test("blocks round-trip to text and back", () => {
    const text = blocksToPlainText(markdownToBlocks(SAMPLE));
    assert.match(text, /Weekly report/);
    assert.match(text, /Databricks jobs finished on time/);
    assert.match(text, /\| ingest \| 42 \| 0 \|/);
    assert.equal(markdownToBlocks(text).length, markdownToBlocks(SAMPLE).length);
  });
});

describe("local generation", () => {
  test("a .docx is generated and reads back with its words", async () => {
    const bytes = await generateDocxBytes("Weekly report", markdownToBlocks(SAMPLE));
    assert.ok(bytes.length > 1000);
    const text = await extractDocxText(bytes);
    assert.match(text, /Weekly report/);
    assert.match(text, /Databricks jobs finished on time/);
    assert.match(text, /ingest/);
  });
  test("a .pdf is generated with pages and reads back with its words", async () => {
    const bytes = await generatePdfBytes("Weekly report", markdownToBlocks(SAMPLE));
    assert.ok(bytes.length > 1000);
    const loaded = await PDFDocument.load(bytes);
    assert.ok(loaded.getPageCount() >= 1);
    const text = await extractPdfText(bytes);
    assert.match(text, /Weekly report/);
    assert.match(text, /pipeline ran clean/);
  });
  test("a long document paginates past one page", async () => {
    const longText = Array.from({ length: 120 }, (_, index) => `Paragraph ${index + 1} of the long report, with enough words to fill the page.`).join("\n\n");
    const bytes = await generatePdfBytes("Long report", markdownToBlocks(longText));
    const loaded = await PDFDocument.load(bytes);
    assert.ok(loaded.getPageCount() > 1);
  });
});

describe("conversion", () => {
  test(".docx to .pdf keeps the words", async () => {
    const docx = await textToDocxBytes("Notes", "# Notes\n\nHello world.\n\n- one\n- two");
    const pdf = await docxToPdfBytes(docx);
    const text = await extractPdfText(pdf);
    assert.match(text, /Hello world/);
    assert.match(text, /one/);
  });
  test(".pdf to .docx keeps the words", async () => {
    const pdf = await textToPdfBytes("Notes", "# Notes\n\nHello world.\n\n- one\n- two");
    const docx = await pdfToDocxBytes(pdf);
    const text = await extractDocxText(docx);
    assert.match(text, /Hello world/);
    assert.match(text, /one/);
  });
});

describe("docKindFor", () => {
  test("names docx, pdf and legacy doc, and nothing else", () => {
    assert.equal(docKindFor("report.docx"), "docx");
    assert.equal(docKindFor("report.PDF"), "pdf");
    assert.equal(docKindFor("old.doc"), "doc");
    assert.equal(docKindFor("notes.txt"), null);
    assert.equal(docKindFor("slides.pptx"), null);
  });
});

describe("findDocPaths", () => {
  test("finds generated documents named in a reply", () => {
    const paths = findDocPaths("Saved the report to docs/weekly.pdf and the brief to brief.docx. See https://example.com/x.pdf for the old one.");
    assert.deepEqual(paths, ["docs/weekly.pdf", "brief.docx"]);
  });
  test("skips URLs, absolute paths and escapes", () => {
    assert.deepEqual(findDocPaths("see /etc/passwd.pdf and ../secret.docx"), []);
    assert.deepEqual(findDocPaths("nothing here"), []);
  });
});
