#!/usr/bin/env -S node --experimental-strip-types
// Tokens per solved task, before and after RLM tool-result compression, on a fixed corpus.
// A harness check, not a live-model eval: no model runs, no network. Before = the old
// plain head cut plus 16k offset pages until the fact appears; after = the compressed
// summary, plus one search query when the fact is not in the summary.
//   node --experimental-strip-types scripts/bench-tool-compression.ts [--out FILE]
import { parseArgs } from "node:util";
import { writeFileSync } from "node:fs";
import { compressToolResult, searchToolResult } from "../server/tool-result-compress.ts";
import { estimateTokens } from "../server/token-estimate/estimate.ts";

const PAGE_CHARS = 16_000;
const filler = (n: number) => Array.from({ length: n }, (_, i) => `filler line ${i} with nothing to keep`).join("\n");

interface Task { name: string; text: string; question: string; fact: string; search?: string }

const TASKS: Task[] = [
  {
    name: "build-log",
    text: [
      filler(250),
      "Compiling 214 modules...",
      filler(250),
      "ERROR: build failed at step 41: missing module 'acme-auth' (exit code 3)",
      filler(200),
      "Tests: 41 passed, 3 failed, 2 skipped. Total: 46.",
      filler(200),
    ].join("\n"),
    question: "What failed in the build, and why?",
    fact: "ERROR: build failed at step 41",
  },
  {
    name: "test-run",
    text: [
      filler(300),
      "FAIL src/payments/refund.test.ts > refunds a duplicate charge (timeout after 5000ms)",
      filler(150),
      "FAIL src/orders/export.test.ts > writes the CSV header once (expected 1 header, got 2)",
      filler(150),
      "Tests: 118 passed, 2 failed. Total: 120.",
      filler(150),
    ].join("\n"),
    question: "How many tests failed, and which ones?",
    fact: "Tests: 118 passed, 2 failed",
  },
  {
    name: "id-lookup",
    text: [
      filler(280),
      "deployment 9f2c41a0-7b3e-4d1a-9c88-2e5f6a7b8c9d /srv/app/releases/2026-12-05-0431 status: ok",
      filler(220),
      "deployment 41b8d2e7-0a4f-4c2b-8d19-6a3e5f7c9b2a /srv/app/releases/2026-12-04-2210 status: rolled back",
      filler(220),
      "Total deployments: 2.",
      filler(100),
    ].join("\n"),
    question: "Which release path belongs to deployment 41b8d2e7-0a4f-4c2b-8d19-6a3e5f7c9b2a?",
    fact: "/srv/app/releases/2026-12-04-2210",
  },
  {
    name: "plain-note-search",
    text: [
      filler(500),
      "the quokka migration window opens overnight and finishes before dawn",
      filler(300),
      "Jobs: 12 queued, 3 running, 1 failed. Total: 16.",
      filler(120),
    ].join("\n"),
    question: "What is the quokka migration window?",
    fact: "quokka migration window opens overnight",
    search: "quokka",
  },
];

interface Result {
  name: string;
  question: string;
  chars: number;
  beforeTokens: number;
  afterTokens: number;
  savedPct: number;
  pagesBefore: number;
  searchUsedAfter: boolean;
  factFoundBefore: boolean;
  factFoundAfter: boolean;
}

function runBefore(task: Task): { tokens: number; pages: number; found: boolean } {
  let tokens = 0;
  let pages = 0;
  for (let offset = 0; offset < task.text.length; offset += PAGE_CHARS) {
    const page = task.text.slice(offset, offset + PAGE_CHARS);
    tokens += estimateTokens(page);
    pages += 1;
    if (page.includes(task.fact)) return { tokens, pages, found: true };
  }
  return { tokens, pages, found: false };
}

function runAfter(task: Task): { tokens: number; searchUsed: boolean; found: boolean } {
  const summary = compressToolResult(task.text);
  let tokens = summary.tokensAfter;
  if (summary.text.includes(task.fact)) return { tokens, searchUsed: false, found: true };
  const found = searchToolResult(task.text, task.search ?? task.fact);
  const rendered = found.matches.map((match) => `line ${match.line}: ${match.text}`).join("\n");
  tokens += estimateTokens(rendered);
  return { tokens, searchUsed: true, found: found.matches.some((match) => match.text.includes(task.fact)) };
}

const args = parseArgs({ options: { out: { type: "string" } } });
const results: Result[] = TASKS.map((task) => {
  const before = runBefore(task);
  const after = runAfter(task);
  return {
    name: task.name,
    question: task.question,
    chars: task.text.length,
    beforeTokens: before.tokens,
    afterTokens: after.tokens,
    savedPct: Math.round((1 - after.tokens / before.tokens) * 1000) / 10,
    pagesBefore: before.pages,
    searchUsedAfter: after.searchUsed,
    factFoundBefore: before.found,
    factFoundAfter: after.found,
  };
});
const beforeTotal = results.reduce((sum, result) => sum + result.beforeTokens, 0);
const afterTotal = results.reduce((sum, result) => sum + result.afterTokens, 0);
const report = {
  bench: "tool-compression",
  note: "Harness check on a fixed corpus: no model calls, no network. Before = plain 16k head cut + 16k offset pages until the fact appears. After = compressed summary, plus one search query when the fact is not in the summary.",
  tasks: results,
  totals: {
    beforeTokens: beforeTotal,
    afterTokens: afterTotal,
    tokensSaved: beforeTotal - afterTotal,
    savedPct: Math.round((1 - afterTotal / beforeTotal) * 1000) / 10,
    factsFoundBefore: results.filter((result) => result.factFoundBefore).length,
    factsFoundAfter: results.filter((result) => result.factFoundAfter).length,
  },
};
if (args.values.out) writeFileSync(args.values.out, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
