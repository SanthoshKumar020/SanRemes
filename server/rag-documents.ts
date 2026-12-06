// Parsed documents for RAG: Markdown a LiteParse parse produced, kept on
// disk so native RAG can retrieve it like any other local document. Only
// documents parsed while enhanced parsing is on land here; the store is
// capped, and a reader failure returns no documents rather than failing a
// turn.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "./config.ts";
import type { RagDocument } from "./rag-sources.ts";

export const PARSED_DOCUMENTS_DIRNAME = "documents";
export const MAX_PARSED_DOCUMENTS = 200;
export const MAX_PARSED_DOCUMENT_CHARS = 8_000;

export function parsedDocumentsDir(dataDir: string = DATA_DIR): string {
  return join(dataDir, PARSED_DOCUMENTS_DIRNAME);
}

function safeStem(title: string): string {
  const stem = title
    .replace(/\.[a-z0-9]{1,10}$/i, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .toLowerCase();
  return stem || "document";
}

function pruneParsedDocuments(dir: string): void {
  let entries: Array<{ path: string; mtimeMs: number }>;
  try {
    entries = readdirSync(dir)
      .filter((name) => name.endsWith(".md"))
      .map((name) => ({ path: join(dir, name), mtimeMs: statSync(join(dir, name)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return;
  }
  for (const entry of entries.slice(MAX_PARSED_DOCUMENTS)) {
    try {
      rmSync(entry.path, { force: true });
    } catch {
      continue;
    }
  }
}

export function saveParsedDocument(title: string, markdown: string, opts: { at?: number; dataDir?: string } = {}): string | null {
  const text = markdown.trim();
  if (!text) return null;
  const dir = parsedDocumentsDir(opts.dataDir);
  try {
    mkdirSync(dir, { recursive: true });
    const at = opts.at ?? Date.now();
    const digest = createHash("sha1").update(`${title}\n${at}`).digest("hex").slice(0, 8);
    const path = join(dir, `${safeStem(title)}-${digest}.md`);
    writeFileSync(path, text.slice(0, MAX_PARSED_DOCUMENT_CHARS), "utf8");
    pruneParsedDocuments(dir);
    return path;
  } catch {
    return null;
  }
}

export function readDocumentDocuments(dataDir: string = DATA_DIR): RagDocument[] {
  const dir = parsedDocumentsDir(dataDir);
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".md"));
  } catch {
    return [];
  }
  const docs: RagDocument[] = [];
  for (const name of names) {
    const path = join(dir, name);
    try {
      const stat = statSync(path);
      const text = readFileSync(path, "utf8").trim();
      if (!text) continue;
      docs.push({
        source: `document/${name}`,
        kind: "document",
        title: name.replace(/-[0-9a-f]{8}\.md$/, "").replaceAll("-", " "),
        text: text.slice(0, MAX_PARSED_DOCUMENT_CHARS),
        at: stat.mtimeMs,
      });
    } catch {
      continue;
    }
  }
  return docs.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, MAX_PARSED_DOCUMENTS);
}

export function parsedDocumentsExist(dataDir: string = DATA_DIR): boolean {
  try {
    return existsSync(parsedDocumentsDir(dataDir)) && readdirSync(parsedDocumentsDir(dataDir)).some((name) => name.endsWith(".md"));
  } catch {
    return false;
  }
}
