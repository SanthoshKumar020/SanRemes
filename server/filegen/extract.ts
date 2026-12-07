// Reading a document back: the text inside a .pdf, .docx or .pptx file, so a
// bot can work with a file the person already has, not only generate a new
// one. The format work lives here, in code; the skill prose only says when
// to call it. PDF goes through LiteParse when enhanced parsing is on and
// falls back to unpdf (Mozilla's PDF.js, pure JavaScript), Word through
// mammoth, PowerPoint through the ZIP reader below — a .pptx
// is a ZIP of XML, and its slides hold their text in <a:t> runs. A .xlsx is
// read the same way the excel skill already reads one: DuckDB read_xlsx.
import { existsSync, statSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";

import mammoth from "mammoth";
import { extractText } from "unpdf";

import { loadConfig } from "../config.ts";
import { resolveLiteParseBackend, tryLiteParseDocument, type LiteParseBackend, type LiteParseOptions } from "../ocr/liteparse.ts";
import { saveParsedDocument } from "../rag-documents.ts";
import { isInside, resolveThroughLinks } from "../sentinel/paths.ts";
import { fail, FilegenFailure } from "./types.ts";

export interface DocumentExtractOptions {
  liteparse?: boolean;
  backend?: LiteParseBackend;
  liteparseLoad?: LiteParseOptions["load"];
  dataDir?: string;
}

export const EXTRACT_MAX_BYTES = 10_000_000;
export const EXTRACT_MAX_CHARS = 200_000;

export type ExtractableKind = "pdf" | "docx" | "pptx";

export interface ExtractedDocument {
  kind: ExtractableKind;
  text: string;
  /** PDF page count, or the slide count of a deck; null for a Word document. */
  pages: number | null;
}

export function extractKindFor(filename: string): ExtractableKind | null {
  if (/\.pdf$/i.test(filename)) return "pdf";
  if (/\.docx$/i.test(filename)) return "docx";
  if (/\.pptx$/i.test(filename)) return "pptx";
  return null;
}

/** A path a document may be read from: inside one of the export roots, links
 * followed, so a link inside an allowed folder cannot lead the read out. */
export function resolveExtractPath(roots: string[], requested: string): string {
  const allowed = roots.filter((root) => root && isAbsolute(root)).map((root) => resolve(root));
  if (!allowed.length) fail("invalid_input", "There is no folder to read from on this computer.");
  if (!requested || !requested.trim()) fail("invalid_input", "path is required.");
  const target = resolve(isAbsolute(requested) ? requested : join(allowed[0]!, requested));
  const real = resolveThroughLinks(target);
  if (!allowed.some((root) => isInside(real, resolveThroughLinks(root)))) {
    fail("invalid_input", `${requested} is outside the folders a document may be read from. Read a file inside ${allowed.join(" or ")}.`);
  }
  if (!existsSync(real) || !statSync(real).isFile()) {
    fail("invalid_input", `${requested} could not be read. Check the file exists, then try again.`);
  }
  return real;
}

/** The text of one slide XML file: the <a:t> runs, in order, one per line. */
function slideText(xml: string): string {
  const runs: string[] = [];
  for (const match of xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)) {
    runs.push(unescapeXml(match[1]!));
  }
  return runs.join("\n");
}

function unescapeXml(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** The deflated or stored entries of a ZIP, read through its central
 * directory: the local headers of some writers carry no sizes, so the
 * central directory is the only place the sizes are guaranteed. */
function unzipXml(buffer: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  const end = buffer.lastIndexOf(Buffer.from("PK\x05\x06"));
  if (end < 0) return entries;
  const total = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < total; i += 1) {
    if (buffer.subarray(at, at + 4).toString("ascii") !== "PK\x01\x02") break;
    const method = buffer.readUInt16LE(at + 10);
    const compressedSize = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const localOffset = buffer.readUInt32LE(at + 42);
    const name = buffer.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const local = localOffset;
    if (buffer.subarray(local, local + 4).toString("ascii") !== "PK\x03\x04") break;
    const localNameLength = buffer.readUInt16LE(local + 26);
    const localExtraLength = buffer.readUInt16LE(local + 28);
    const start = local + 30 + localNameLength + localExtraLength;
    const data = buffer.subarray(start, start + compressedSize);
    if (method === 0) entries.set(name, data.toString("utf8"));
    else if (method === 8) entries.set(name, inflateRawSync(data).toString("utf8"));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function extractPptx(buffer: Buffer): Promise<ExtractedDocument> {
  const entries = unzipXml(buffer);
  const slides = [...entries.keys()]
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  if (!slides.length) throw new FilegenFailure("invalid_input", "That .pptx has no slides to read.");
  const text = slides.map((name) => slideText(entries.get(name)!)).filter(Boolean).join("\n\n");
  return { kind: "pptx", text, pages: slides.length };
}

export async function extractDocumentText(buffer: Buffer, filename: string, opts: DocumentExtractOptions = {}): Promise<ExtractedDocument> {
  const kind = extractKindFor(filename);
  if (!kind) {
    throw new FilegenFailure(
      "invalid_input",
      "Send a PDF (.pdf), Word (.docx) or PowerPoint (.pptx) file.",
    );
  }
  if (buffer.length === 0) throw new FilegenFailure("invalid_input", "That file is empty.");
  if (buffer.length > EXTRACT_MAX_BYTES) {
    throw new FilegenFailure("invalid_input", `That file is too large to read: files up to ${EXTRACT_MAX_BYTES / 1_000_000} MB can be read.`);
  }
  let result: ExtractedDocument;
  try {
    if (kind === "pdf") {
      const lite = await tryLiteParseDocument(buffer, {
        backend: resolveLiteParseBackend(opts, loadConfig()),
        load: opts.liteparseLoad,
      });
      if (lite) {
        result = { kind, text: lite.text, pages: lite.pages };
        if (lite.text.trim()) saveParsedDocument(basename(filename), lite.text, { dataDir: opts.dataDir });
      } else {
        const parsed = await extractText(new Uint8Array(buffer), { mergePages: true });
        result = { kind, text: parsed.text, pages: parsed.totalPages };
      }
    } else if (kind === "docx") {
      result = { kind, text: (await mammoth.extractRawText({ buffer })).value, pages: null };
    } else {
      result = await extractPptx(buffer);
    }
  } catch (error) {
    if (error instanceof FilegenFailure) throw error;
    throw new FilegenFailure("invalid_input", "That file could not be read. Check it opens, then try again.");
  }
  const text = result.text.replace(/\r\n?/g, "\n").trim();
  if (!text) throw new FilegenFailure("invalid_input", "No readable text was found in that file.");
  return { ...result, text: text.slice(0, EXTRACT_MAX_CHARS) };
}
