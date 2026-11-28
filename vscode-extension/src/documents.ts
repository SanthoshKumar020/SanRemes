/** Documents, generated and converted on this machine, without the server:
 * a chat transcript or any markdown text becomes a real .docx (docx lib) or
 * .pdf (pdf-lib); a .docx is read back with mammoth and a .pdf with
 * pdfjs-dist, so a document can be edited as text and regenerated. What
 * this cannot do: keep a document's original layout. A conversion rebuilds
 * the text as headings, paragraphs, bullets and tables, and a regenerated
 * PDF is a new layout, not the old one with edits in place. A legacy .doc
 * (binary Word, not .docx) cannot be read at all without LibreOffice, which
 * this machine may not have. */

import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import mammoth from "mammoth";
import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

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

function docxParagraph(block: DocBlock): Paragraph {
  if (block.type === "heading") {
    return new Paragraph({
      heading: block.level === 1 ? HeadingLevel.HEADING_1 : block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
      children: [new TextRun({ text: block.text ?? "", bold: true })],
    });
  }
  if (block.type === "bullets") {
    return new Paragraph({ children: block.items?.map((item) => new TextRun({ text: item })) ?? [] });
  }
  return new Paragraph({ children: [new TextRun({ text: block.text ?? "" })] });
}

function docxTable(block: DocBlock): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: (block.headers ?? []).map(
      (header) =>
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: "334D9E" },
          children: [new Paragraph({ children: [new TextRun({ text: header, bold: true, color: "FFFFFF" })] })],
        }),
    ),
  });
  const rows = (block.rows ?? []).map(
    (row) =>
      new TableRow({
        children: row.map((cell) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: cell })] })] })),
      }),
  );
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...rows] });
}

/** A real .docx from a title and blocks. */
export async function generateDocxBytes(title: string, blocks: readonly DocBlock[]): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title, bold: true })] }),
  ];
  for (const block of blocks) {
    if (block.type === "table") children.push(docxTable(block));
    else if (block.type === "bullets") {
      for (const item of block.items ?? []) {
        children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: item })] }));
      }
    } else children.push(docxParagraph(block));
  }
  const document = new Document({
    creator: "SanRemes",
    title,
    sections: [{ children }],
  });
  return Packer.toBuffer(document);
}

export async function textToDocxBytes(title: string, text: string): Promise<Buffer> {
  return generateDocxBytes(title, markdownToBlocks(text));
}

/** The text of a .docx, headings and paragraphs in order, tables as
 * pipe-joined lines. Formatting is not kept: this is the text to edit. */
export async function extractDocxText(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value.replace(/\r\n/g, "\n").trim();
}

/** A real .pdf from a title and blocks: A4, paginated, page numbers at the
 * foot. Tables are drawn with equal columns and a shaded header row. */
export async function generatePdfBytes(title: string, blocks: readonly DocBlock[]): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const [pageWidth, pageHeight] = PageSizes.A4;
  const margin = 56;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = margin + 20;

  let page: PDFPage = document.addPage(PageSizes.A4);
  let y = pageHeight - margin;
  let pageNumber = 1;

  const newPage = (): void => {
    page = document.addPage(PageSizes.A4);
    pageNumber += 1;
    y = pageHeight - margin;
  };
  const ensure = (needed: number): void => {
    if (y - needed < bottomLimit) newPage();
  };
  const stampPageNumber = (pageToStamp: PDFPage, number: number): void => {
    const label = `Page ${number}`;
    const width = regular.widthOfTextAtSize(label, 9);
    pageToStamp.drawText(label, {
      x: (pageWidth - width) / 2,
      y: 28,
      size: 9,
      font: regular,
      color: rgb(0.42, 0.45, 0.5),
    });
  };
  const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const trial = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(trial, size) <= width) current = trial;
      else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length > 0 ? lines : [""];
  };
  const drawLines = (lines: string[], font: PDFFont, size: number, leading: number, x = margin): void => {
    for (const line of lines) {
      ensure(leading);
      page.drawText(line, { x, y: y - size, size, font, color: rgb(0.12, 0.16, 0.22) });
      y -= leading;
    }
  };
  const drawTable = (block: DocBlock): void => {
    const headers = block.headers ?? [];
    const rows = block.rows ?? [];
    if (headers.length === 0) return;
    const columns = headers.length;
    const columnWidth = contentWidth / columns;
    const rowHeight = 20;
    const drawRow = (cells: string[], header: boolean): void => {
      ensure(rowHeight);
      const top = y;
      if (header) {
        page.drawRectangle({ x: margin, y: top - rowHeight, width: contentWidth, height: rowHeight, color: rgb(0.2, 0.3, 0.62) });
      }
      cells.forEach((cell, index) => {
        const text = cell.length > 40 ? `${cell.slice(0, 37)}…` : cell;
        page.drawText(text, {
          x: margin + index * columnWidth + 6,
          y: top - 14,
          size: 10,
          font: header ? bold : regular,
          color: header ? rgb(1, 1, 1) : rgb(0.12, 0.16, 0.22),
        });
      });
      page.drawRectangle({ x: margin, y: top - rowHeight, width: contentWidth, height: rowHeight, borderColor: rgb(0.82, 0.84, 0.88), borderWidth: 0.5 });
      y -= rowHeight;
    };
    drawRow(headers, true);
    for (const row of rows) drawRow(row, false);
    y -= 8;
  };

  stampPageNumber(page, pageNumber);
  const titleLines = wrap(title, bold, 22, contentWidth);
  drawLines(titleLines, bold, 22, 30);
  y -= 10;
  for (const block of blocks) {
    if (block.type === "heading") {
      const size = block.level === 1 ? 16 : block.level === 2 ? 13 : 11;
      const font = bold;
      drawLines(wrap(block.text ?? "", font, size, contentWidth), font, size, size + 6);
      y -= 4;
    } else if (block.type === "paragraph") {
      drawLines(wrap(block.text ?? "", regular, 11, contentWidth), regular, 11, 16);
      y -= 4;
    } else if (block.type === "bullets") {
      for (const item of block.items ?? []) {
        drawLines(wrap(`•  ${item}`, regular, 11, contentWidth), regular, 11, 16);
      }
      y -= 4;
    } else if (block.type === "table") {
      drawTable(block);
    }
  }
  const pages = document.getPages();
  pages.forEach((pageToStamp, index) => {
    if (index > 0) stampPageNumber(pageToStamp, index + 1);
  });
  return document.save();
}

export async function textToPdfBytes(title: string, text: string): Promise<Uint8Array> {
  return generatePdfBytes(title, markdownToBlocks(text));
}

/** The text of a .pdf, page by page in order. Layout is not kept: this is
 * the text to edit. */
export async function extractPdfText(buffer: Buffer | Uint8Array): Promise<string> {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const document = await getDocument({ data, verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let index = 1; index <= document.numPages; index += 1) {
    const page = await document.getPage(index);
    const content = await page.getTextContent();
    // pdf.js hands back one item per word (each flagged as a line end), so
    // rebuild lines from the glyph positions instead of trusting hasEOL:
    // sort top-to-bottom, group by y, order left-to-right, join with spaces.
    const items: Array<{ str: string; x: number; y: number }> = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const transform = "transform" in item ? (item.transform as number[] | undefined) : undefined;
      items.push({ str: item.str as string, x: transform?.[4] ?? 0, y: transform?.[5] ?? 0 });
    }
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: string[] = [];
    let lineY: number | null = null;
    for (const item of items) {
      if (lineY === null || Math.abs(item.y - lineY) > 2) {
        lines.push(item.str);
        lineY = item.y;
      } else {
        lines[lines.length - 1] += ` ${item.str}`;
      }
    }
    pages.push(`Page ${index + 1}\n${lines.join("\n")}`);
  }
  return pages.join("\n\n").trim();
}

/** .docx to .pdf by reading the text out and rebuilding it as a PDF. The
 * words survive; the original layout, fonts and images do not. */
export async function docxToPdfBytes(buffer: Buffer): Promise<Uint8Array> {
  const text = await extractDocxText(buffer);
  return textToPdfBytes("Converted document", text);
}

/** .pdf to .docx by reading the text out and rebuilding it as a Word file.
 * The words survive; the original layout, fonts and images do not. */
export async function pdfToDocxBytes(buffer: Buffer | Uint8Array): Promise<Buffer> {
  const text = await extractPdfText(buffer);
  return textToDocxBytes("Converted document", text);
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
