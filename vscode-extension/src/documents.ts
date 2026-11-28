/** Documents, generated and converted on this machine, without the server:
 * a chat transcript or any markdown text becomes a real .docx or .pdf; a
 * .docx or .pdf is read back as text, so a document can be edited as text
 * and regenerated. What this cannot do: keep a document's original layout.
 * A conversion rebuilds the text as headings, paragraphs, bullets and
 * tables, and a regenerated PDF is a new layout, not the old one with edits
 * in place. A legacy .doc (binary Word, not .docx) cannot be read at all
 * without LibreOffice, which this machine may not have.
 *
 * This module itself imports nothing heavy: the .docx/.pdf libraries live
 * in documents-io.ts, loaded lazily at first use. The extension host is a
 * DOM-free Node process, and a document library that touches a browser
 * global at load time crashes activation before the chat view registers —
 * pdfjs-dist did exactly that in 0.3.0 (its legacy build read DOMMatrix at
 * module scope, so `activate()` never ran). A failure in documents-io can
 * only surface as a panel error when a document feature is used, never as
 * a dead extension. */

export type DocBlockType = "heading" | "paragraph" | "bullets" | "table";

export interface DocBlock {
  type: DocBlockType;
  level?: 1 | 2 | 3;
  text?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
}

export const DOC_LIMITS = {
  blocksMax: 200,
  textMax: 2_000,
  bulletsMax: 30,
  tableRowsMax: 50,
  tableColumnsMax: 8,
} as const;

function clampText(text: string): string {
  return text.length > DOC_LIMITS.textMax ? text.slice(0, DOC_LIMITS.textMax) : text;
}

/** Markdown-ish text into blocks: `#`/`##`/`###` headings, `- ` bullet
 * runs, `| a | b |` tables, blank-line paragraphs. Code fences and links
 * are kept as plain text; nothing here renders markdown formatting. */
export function markdownToBlocks(text: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  const push = (block: DocBlock): void => {
    if (blocks.length < DOC_LIMITS.blocksMax) blocks.push(block);
  };
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      push({ type: "heading", level: heading[1].length as 1 | 2 | 3, text: clampText(heading[2].trim()) });
      i += 1;
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim()) && items.length < DOC_LIMITS.bulletsMax) {
        items.push(clampText(lines[i].trim().replace(/^[-*]\s+/, "")));
        i += 1;
      }
      if (items.length > 0) push({ type: "bullets", items });
      continue;
    }
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const rows: string[][] = [];
      const cells = (row: string): string[] =>
        row
          .slice(1, -1)
          .split("|")
          .map((cell) => clampText(cell.trim()))
          .slice(0, DOC_LIMITS.tableColumnsMax);
      const headers = cells(trimmed);
      i += 1;
      if (i < lines.length && /^\|[\s:|-]+\|$/.test(lines[i].trim())) i += 1;
      while (i < lines.length && lines[i].trim().startsWith("|") && rows.length < DOC_LIMITS.tableRowsMax) {
        rows.push(cells(lines[i].trim()));
        i += 1;
      }
      if (headers.length > 0) push({ type: "table", headers, rows });
      continue;
    }
    const paragraph: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (!next || next.startsWith("#") || /^[-*]\s+/.test(next) || next.startsWith("|")) break;
      paragraph.push(next);
      i += 1;
    }
    push({ type: "paragraph", text: clampText(paragraph.join(" ")) });
  }
  return blocks;
}

/** Blocks back to plain text, for the edit-as-text round trip. */
export function blocksToPlainText(blocks: readonly DocBlock[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.type === "heading") lines.push(`${"#".repeat(block.level ?? 1)} ${block.text ?? ""}`);
    else if (block.type === "paragraph") lines.push(block.text ?? "");
    else if (block.type === "bullets") for (const item of block.items ?? []) lines.push(`- ${item}`);
    else if (block.type === "table") {
      if (block.headers) lines.push(`| ${block.headers.join(" | ")} |`);
      for (const row of block.rows ?? []) lines.push(`| ${row.join(" | ")} |`);
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

type DocumentsIo = typeof import("./documents-io");

let ioPromise: Promise<DocumentsIo> | null = null;

/** The heavy document libraries, loaded once at first use and never at
 * extension startup. A failure here rejects the caller's await, which the
 * panel already reports as a plain error; it can never stop activation. */
function loadDocumentsIo(): Promise<DocumentsIo> {
  ioPromise ??= import("./documents-io");
  return ioPromise;
}

export async function generateDocxBytes(title: string, blocks: readonly DocBlock[]): Promise<Buffer> {
  return (await loadDocumentsIo()).generateDocxBytes(title, blocks);
}

export async function textToDocxBytes(title: string, text: string): Promise<Buffer> {
  return (await loadDocumentsIo()).textToDocxBytes(title, text);
}

export async function extractDocxText(buffer: Buffer): Promise<string> {
  return (await loadDocumentsIo()).extractDocxText(buffer);
}

export async function generatePdfBytes(title: string, blocks: readonly DocBlock[]): Promise<Uint8Array> {
  return (await loadDocumentsIo()).generatePdfBytes(title, blocks);
}

export async function textToPdfBytes(title: string, text: string): Promise<Uint8Array> {
  return (await loadDocumentsIo()).textToPdfBytes(title, text);
}

export async function extractPdfText(buffer: Buffer | Uint8Array): Promise<string> {
  return (await loadDocumentsIo()).extractPdfText(buffer);
}

export async function docxToPdfBytes(buffer: Buffer): Promise<Uint8Array> {
  return (await loadDocumentsIo()).docxToPdfBytes(buffer);
}

export async function pdfToDocxBytes(buffer: Buffer | Uint8Array): Promise<Buffer> {
  return (await loadDocumentsIo()).pdfToDocxBytes(buffer);
}

export type DocKind = "docx" | "pdf" | "doc" | null;

/** What a filename is, for the convert/edit flows. `.doc` is the legacy
 * binary Word format: named here only so the panel can refuse it plainly
 * instead of failing on it. */
export function docKindFor(fileName: string): DocKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".doc")) return "doc";
  return null;
}

/** Workspace-relative .pdf/.docx/.pptx paths named in a bot reply, for the
 * panel's Open buttons. URLs are skipped, and a path must stay inside the
 * workspace. */
export function findDocPaths(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const pattern = /(?:^|[\s"'`(])([A-Za-z0-9_][\w./-]*\.(?:pdf|docx|pptx))(?=[\s"'`).,;:!?]|$)/g;
  for (const match of text.matchAll(pattern)) {
    const candidate = match[1];
    if (candidate.includes("://") || candidate.startsWith("/") || candidate.includes("..")) continue;
    if (candidate.split("/").some((part) => part === "" || part === "." || part === "..")) continue;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      found.push(candidate);
    }
  }
  return found;
}
