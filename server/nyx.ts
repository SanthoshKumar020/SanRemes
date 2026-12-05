// nyx: local, single-user long-term memory with no model on the write path.
// Thread summaries (v0.1.36) and MEMORY.md are model-shaped or hand-written;
// nyx writes structured facts deterministically instead: fixed rules read a
// turn's text and pull out preferences, decisions, commitments and identity
// facts, and reads them back with plain token retrieval. Nothing here calls a
// model, an embedding, or the memory-capture machinery — the rules are the
// whole write path, so a fact's origin is always explainable from the text
// that produced it. A newer fact with the same subject and predicate
// supersedes the older one; superseded facts are kept, never silently edited.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const NYX_FILE = "nyx.json";
/** A capture reads at most this much text; longer turns are cut, not summarized. */
export const NYX_CAPTURE_MAX_CHARS = 20_000;
/** A fact value longer than this is cut at the end, never rewritten. */
export const NYX_VALUE_MAX_CHARS = 240;
/** Facts are bounded; the oldest superseded facts leave first. */
export const NYX_FACT_MAX = 2000;

export type NyxPredicate = "prefers" | "likes" | "dislikes" | "decided" | "will" | "is";

export interface NyxFact {
  id: string;
  subject: string;
  predicate: NyxPredicate;
  value: string;
  source: string;
  capturedAt: number;
  superseded: boolean;
}

export interface NyxStore {
  capture(text: string, source: string): NyxFact[];
  facts(): NyxFact[];
  allFacts(): NyxFact[];
  bySubject(subject: string): NyxFact[];
  search(query: string): NyxFact[];
  save(): void;
  load(): void;
  loadError(): string | null;
  count(): number;
}

export interface NyxStoreOptions {
  filePath?: string;
  now?: () => number;
}

const SENTENCE_SPLIT = /(?<=[.!?\n])\s+/;

const PREFERENCE = /^.*?i (prefer|like|love|don't like|do not like|dislike|hate)\s+(.+)$/i;
const DECISION = /^(?:we |i )?decided (?:to |that )?(.+)$/i;
const DECISION_LABEL = /^decision:\s*(.+)$/i;
const COMMITMENT = /^.*?i (?:will|am going to|'ll)\s+(.+)$/i;
const IDENTITY = /^.*?my (name|role|job|city|timezone|location|company|team) is\s+(.+)$/i;

function cleanValue(value: string): string {
  const cleaned = value.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  if (cleaned.length <= NYX_VALUE_MAX_CHARS) return cleaned;
  return `${cleaned.slice(0, NYX_VALUE_MAX_CHARS - 1).trimEnd()}…`;
}

function extractFromSentence(sentence: string, source: string, at: number): NyxFact | null {
  const text = sentence.trim();
  if (!text || text.length > 400) return null;
  const base = { id: randomUUID(), source, capturedAt: at, superseded: false };
  const identity = IDENTITY.exec(text);
  if (identity) {
    return { ...base, subject: identity[1]!.toLowerCase(), predicate: "is", value: cleanValue(identity[2]!) };
  }
  const preference = PREFERENCE.exec(text);
  if (preference) {
    const verb = preference[1]!.toLowerCase();
    const predicate: NyxPredicate = verb === "prefer" ? "prefers" : verb === "don't like" || verb === "do not like" || verb === "dislike" || verb === "hate" ? "dislikes" : "likes";
    return { ...base, subject: "preferences", predicate, value: cleanValue(preference[2]!) };
  }
  const decision = DECISION.exec(text) ?? DECISION_LABEL.exec(text);
  if (decision) return { ...base, subject: "decisions", predicate: "decided", value: cleanValue(decision[1]!) };
  const commitment = COMMITMENT.exec(text);
  if (commitment) return { ...base, subject: "commitments", predicate: "will", value: cleanValue(commitment[1]!) };
  return null;
}

/** The deterministic write path: fixed rules over sentences, no model call. Returns the facts this text produced. */
export function extractNyxFacts(text: string, source: string, at: number = Date.now()): NyxFact[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const facts: NyxFact[] = [];
  for (const sentence of text.slice(0, NYX_CAPTURE_MAX_CHARS).split(SENTENCE_SPLIT)) {
    const fact = extractFromSentence(sentence, source, at);
    if (fact) facts.push(fact);
  }
  return facts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseFact(value: unknown): NyxFact | null {
  if (!isRecord(value)) return null;
  const { id, subject, predicate, value: factValue, source, capturedAt, superseded } = value;
  if (typeof id !== "string" || typeof subject !== "string" || typeof factValue !== "string" || typeof source !== "string") return null;
  if (predicate !== "prefers" && predicate !== "likes" && predicate !== "dislikes" && predicate !== "decided" && predicate !== "will" && predicate !== "is") return null;
  if (typeof capturedAt !== "number" || !Number.isFinite(capturedAt)) return null;
  return { id, subject, predicate, value: factValue, source, capturedAt, superseded: superseded === true };
}

export function createNyxStore(options: NyxStoreOptions = {}): NyxStore {
  const filePath = options.filePath ?? join(DATA_DIR, NYX_FILE);
  const now = options.now ?? Date.now;
  let facts: NyxFact[] = [];
  let error: string | null = null;

  function prune(): void {
    if (facts.length <= NYX_FACT_MAX) return;
    const superseded = facts.filter((fact) => fact.superseded);
    const drop = facts.length - NYX_FACT_MAX;
    const dropping = new Set(superseded.slice(0, drop).map((fact) => fact.id));
    facts = facts.filter((fact) => !dropping.has(fact.id)).slice(-NYX_FACT_MAX);
  }

  const store: NyxStore = {
    capture(text, source) {
      const at = now();
      const fresh = extractNyxFacts(text, source, at);
      for (const fact of fresh) {
        for (const old of facts) {
          if (!old.superseded && old.subject === fact.subject && old.predicate === fact.predicate) old.superseded = true;
        }
        facts.push(fact);
      }
      prune();
      return fresh;
    },
    facts: () => facts.filter((fact) => !fact.superseded),
    allFacts: () => [...facts],
    bySubject: (subject) => facts.filter((fact) => !fact.superseded && fact.subject === subject.toLowerCase()),
    search(query) {
      const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return [];
      return facts.filter((fact) => {
        if (fact.superseded) return false;
        const haystack = `${fact.subject} ${fact.predicate} ${fact.value}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });
    },
    save() {
      mkdirSync(dirname(filePath), { recursive: true });
      writeFileAtomic(filePath, JSON.stringify({ facts }, null, 2));
    },
    load() {
      error = null;
      if (!existsSync(filePath)) {
        facts = [];
        return;
      }
      try {
        const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
        if (!isRecord(parsed) || !Array.isArray(parsed.facts)) throw new Error("nyx file is not a facts object");
        facts = parsed.facts.map(parseFact).filter((fact): fact is NyxFact => fact !== null);
      } catch (caught) {
        facts = [];
        error = caught instanceof Error ? caught.message : "nyx file could not be read";
      }
    },
    loadError: () => error,
    count: () => facts.filter((fact) => !fact.superseded).length,
  };
  return store;
}

/** The process-wide store, backed by nyx.json in the data directory. */
export const nyxStore = createNyxStore();
