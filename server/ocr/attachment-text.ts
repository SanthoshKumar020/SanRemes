import { readFileSync } from "node:fs";
import { basename } from "node:path";

import { extractText } from "unpdf";

import { loadConfig } from "../config.ts";
import { saveParsedDocument } from "../rag-documents.ts";
import { resolveLiteParseBackend, tryLiteParseDocument } from "./liteparse.ts";
import { extractImageText, OCR_MAX_CHARS, type OcrOptions, type OcrResult } from "./ocr.ts";

export type AttachmentTextResult = OcrResult | { ok: false; reason: "unsupported-type" | "read-failed" | "scanned-pdf" };

export async function extractAttachmentText(path: string, mime: string, opts: OcrOptions = {}): Promise<AttachmentTextResult> {
  const normalized = mime.split(";")[0]!.trim().toLowerCase();
  try {
    if (normalized.startsWith("image/")) {
      const image = readFileSync(path);
      const lite = await tryLiteParseDocument(image, {
        backend: resolveLiteParseBackend(opts, loadConfig()),
        load: opts.liteparseLoad,
      });
      if (lite?.text) return { ok: true, text: lite.text.slice(0, OCR_MAX_CHARS), confidence: 100 };
      return extractImageText(image, normalized, opts);
    }
    if (normalized === "application/pdf") {
      const bytes = readFileSync(path);
      const lite = await tryLiteParseDocument(bytes, {
        backend: resolveLiteParseBackend(opts, loadConfig()),
        load: opts.liteparseLoad,
      });
      if (lite) {
        if (!lite.text) return { ok: false, reason: "scanned-pdf" };
        saveParsedDocument(basename(path), lite.text, { dataDir: opts.dataDir });
        return { ok: true, text: lite.text.slice(0, OCR_MAX_CHARS), confidence: 100 };
      }
      const parsed = await extractText(new Uint8Array(bytes), { mergePages: true });
      const text = parsed.text.trim();
      if (!text) return { ok: false, reason: "scanned-pdf" };
      return { ok: true, text: text.slice(0, OCR_MAX_CHARS), confidence: 100 };
    }
    return { ok: false, reason: "unsupported-type" };
  } catch {
    return { ok: false, reason: "read-failed" };
  }
}
