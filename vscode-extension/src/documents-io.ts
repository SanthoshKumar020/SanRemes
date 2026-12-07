/** The heavy document work, imported lazily by documents.ts at first use:
 * .docx via docx, .pdf via pdf-lib, .docx text via mammoth, .pdf text via
 * pdf2json (a fork of pdf.js ported to Node, no DOM). This module must never
 * be a static import of the extension entry: the extension host is a
 * DOM-free Node process, and a document library that touches a browser
 * global at load time would crash activation the way pdfjs-dist did in
 * 0.3.0 (its legacy build read DOMMatrix at module scope). */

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
import PDFParser, { type Output } from "pdf2json";

import { markdownToBlocks, type DocBlock } from "./documents";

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

function decodeRun(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

/** The text of a .pdf, page by page in order. pdf2json hands back one
 * fragment per run with x/y positions, so lines are rebuilt the same way
 * the old reader did: sort top-to-bottom (y grows downward), group by y,
 * order left-to-right, join with spaces. Layout is not kept: this is the
 * text to edit. */
export async function extractPdfText(buffer: Buffer | Uint8Array): Promise<string> {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const parsed = await new Promise<Output>((resolve, reject) => {
    const parser = new PDFParser(null, true);
    parser.on("pdfParser_dataError", (error) => {
      parser.destroy();
      reject(new Error(error instanceof Error ? error.message : String(error)));
    });
    parser.on("pdfParser_dataReady", (output) => {
      parser.destroy();
      resolve(output);
    });
    try {
      parser.parseBuffer(data, 0);
    } catch (error) {
      parser.destroy();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
  const pages: string[] = [];
  parsed.Pages.forEach((page, pageIndex) => {
    const fragments: Array<{ str: string; x: number; y: number }> = [];
    for (const text of page.Texts) {
      for (const run of text.R) {
        const str = decodeRun(run.T);
        if (str.trim()) fragments.push({ str, x: text.x, y: text.y });
      }
    }
    fragments.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines: string[] = [];
    let lineY: number | null = null;
    for (const fragment of fragments) {
      if (lineY === null || Math.abs(fragment.y - lineY) > 0.5) {
        lines.push(fragment.str);
        lineY = fragment.y;
      } else {
        lines[lines.length - 1] += ` ${fragment.str}`;
      }
    }
    pages.push(`Page ${pageIndex + 1}\n${lines.join("\n")}`);
  });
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

export async function textToDocxBytes(title: string, text: string): Promise<Buffer> {
  return generateDocxBytes(title, markdownToBlocks(text));
}

export async function textToPdfBytes(title: string, text: string): Promise<Uint8Array> {
  return generatePdfBytes(title, markdownToBlocks(text));
}
