import type { RagSourceKind } from "./rag-sources.ts";

/** Adaptive chunking: split at document structure (headings), never inside a
 * fenced code block, and never at a fixed size. Small sibling sections merge
 * up to the target; an oversized section splits at paragraph, then sentence,
 * boundaries. Pure string work: no model, no network, no disk. */

export const RAG_CHUNK_TARGET_CHARS = 900;
export const RAG_CHUNK_MAX_CHARS = 1_800;

export interface RagChunkInput {
  source: string;
  kind: RagSourceKind;
  text: string;
  /** Millis since epoch when the source dates the chunk; undefined when it does not. */
  at?: number;
}

export interface RagChunk {
  source: string;
  kind: RagSourceKind;
  /** Heading path from the document root, e.g. "Clients > Acme". Empty for a heading-less document. */
  heading: string;
  text: string;
  /** Millis since epoch when the source dates the chunk; undefined when it does not. */
  at?: number;
}

interface Section {
  heading: string;
  lines: string[];
}

const HEADING = /^(#{1,6})\s+(.*\S)\s*$/;
const FENCE = /^(\s*)(```|~~~)/;
const FRONTMATTER = /^---\s*$/;

function stripFrontmatter(lines: string[]): string[] {
  if (lines[0] !== "---") return lines;
  for (let i = 1; i < lines.length; i++) {
    if (FRONTMATTER.test(lines[i])) return lines.slice(i + 1);
  }
  return lines;
}

function splitSections(text: string): Section[] {
  const lines = stripFrontmatter(text.split("\n"));
  const sections: Section[] = [];
  let current: Section = { heading: "", lines: [] };
  let inFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) inFence = !inFence;
    if (!inFence) {
      const match = HEADING.exec(line);
      if (match) {
        const depth = match[1]!.length;
        const title = match[2]!.trim();
        const parent = current.heading
          .split(" > ")
          .slice(0, depth - 1)
          .join(" > ");
        sections.push(current);
        current = { heading: parent ? `${parent} > ${title}` : title, lines: [] };
        continue;
      }
    }
    current.lines.push(line);
  }
  sections.push(current);
  return sections.filter((section) => section.lines.join("\n").trim().length > 0);
}

function splitSentences(paragraph: string): string[] {
  const parts = paragraph.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g);
  return (parts ?? [paragraph]).map((part) => part.trim()).filter(Boolean);
}

interface TextBlock {
  fenced: boolean;
  text: string;
}

function splitFenceBlocks(text: string): TextBlock[] {
  const out: TextBlock[] = [];
  let buf: string[] = [];
  let fenced = false;
  let inFence = false;
  const flush = () => {
    if (buf.length) out.push({ fenced, text: buf.join("\n") });
    buf = [];
  };
  for (const line of text.split("\n")) {
    if (FENCE.test(line)) {
      if (!inFence) {
        flush();
        fenced = true;
        inFence = true;
      } else {
        buf.push(line);
        flush();
        fenced = false;
        inFence = false;
        continue;
      }
    }
    buf.push(line);
  }
  flush();
  return out;
}

function splitWords(text: string, max: number): string[] {
  const out: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (current && current.length + 1 + word.length > max) {
      out.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current);
  return out;
}

/** A block at a time: a fenced block is never sentence-split, only cut at line
 * boundaries when it alone exceeds the cap; prose splits at paragraphs, then
 * sentences, accumulating toward the target. */
function splitLongText(text: string, target: number, max: number): string[] {
  const out: string[] = [];
  for (const block of splitFenceBlocks(text)) {
    if (block.fenced) {
      if (block.text.length <= max) {
        out.push(block.text);
        continue;
      }
      let current = "";
      for (const line of block.text.split("\n")) {
        if (current && current.length + 1 + line.length > max) {
          out.push(current);
          current = line;
        } else {
          current = current ? `${current}\n${line}` : line;
        }
      }
      if (current) out.push(current);
      continue;
    }
    for (const paragraph of block.text.split(/\n\s*\n/)) {
      const trimmed = paragraph.trim();
      if (!trimmed) continue;
      if (trimmed.length <= target) {
        out.push(trimmed);
        continue;
      }
      let current = "";
      const flushCurrent = () => {
        if (current) out.push(current);
        current = "";
      };
      for (const sentence of splitSentences(trimmed)) {
        if (sentence.length > max) {
          flushCurrent();
          out.push(...splitWords(sentence, max));
          continue;
        }
        if (current && current.length + 1 + sentence.length > target) flushCurrent();
        current = current ? `${current} ${sentence}` : sentence;
      }
      flushCurrent();
    }
  }
  return out;
}

/** One document's chunks. A chunk keeps its section heading so the ranker and
 * the citation can name where it came from; the heading is not part of the
 * chunk text, so a match on the heading alone never ranks a chunk. */
export function chunkDocument(
  input: RagChunkInput,
  opts: { target?: number; max?: number } = {},
): RagChunk[] {
  const target = opts.target ?? RAG_CHUNK_TARGET_CHARS;
  const max = opts.max ?? RAG_CHUNK_MAX_CHARS;
  const chunks: RagChunk[] = [];
  let pending: RagChunk | null = null;
  const flush = () => {
    if (pending) chunks.push(pending);
    pending = null;
  };
  for (const section of splitSections(input.text)) {
    const body = section.lines.join("\n").trim();
    if (!body) continue;
    for (const piece of splitLongText(body, target, max)) {
      if (piece.length <= target && pending && pending.heading === section.heading && pending.text.length + 2 + piece.length <= target) {
        pending.text = `${pending.text}\n\n${piece}`;
        continue;
      }
      flush();
      pending = { source: input.source, kind: input.kind, heading: section.heading, text: piece, ...(input.at !== undefined ? { at: input.at } : {}) };
    }
  }
  flush();
  return chunks;
}
