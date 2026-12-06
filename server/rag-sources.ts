import { join } from "node:path";

import { DATA_DIR } from "./config.ts";
import { readDocumentDocuments } from "./rag-documents.ts";
import { loadBundledSkills, loadUserSkills, mergeSkills } from "./skill-library.ts";
import { listNotes, listSkills, loadNotesDoc, noteExpired } from "./memory-notes.ts";
import { withoutExpired, withoutSuperseded } from "./memory-entries.ts";
import { RunJournalStore } from "./run-journals.ts";
import { memoryDate, memoryFilesOnDisk, readMemoryFile, readMemoryTopic, workspaceDir } from "./workspace.ts";

/** The local stores RAG reads. Everything here already exists on disk; this
 * module only gathers it into documents for chunking. Daily logs stay out,
 * as with automatic recall: they are the bot's diary, not context. Thread
 * notes stay out too: another conversation's notes reach a turn only through
 * session_search, never automatically. */

export type RagSourceKind = "memory" | "note" | "skill" | "journal" | "document";

export interface RagDocument {
  source: string;
  kind: RagSourceKind;
  title: string;
  text: string;
  /** Millis since epoch when the source dates the document; undefined when it does not. */
  at?: number;
}

export const MAX_RAG_DOCUMENTS = 200;
export const MAX_RAG_DOCUMENT_CHARS = 8_000;
export const MAX_RAG_JOURNALS = 20;
const JOURNAL_STEP_CHARS = 200;

export interface RagSourceReaders {
  memoryFiles?: (botId: string) => RagDocument[];
  notes?: (botId: string) => RagDocument[];
  skills?: (botId: string) => RagDocument[];
  journals?: (botId: string) => RagDocument[];
  documents?: (botId: string) => RagDocument[];
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function readMemoryDocuments(botId: string): RagDocument[] {
  const today = memoryDate();
  const out: RagDocument[] = [];
  for (const file of memoryFilesOnDisk(botId)) {
    if (file.path === "memory/archive.md" || file.path.startsWith("memory/log/")) continue;
    let text: string | null = null;
    if (file.path === "MEMORY.md") text = readMemoryFile(botId).text || null;
    else if (file.path.startsWith("memory/")) text = readMemoryTopic(botId, file.path.slice("memory/".length));
    if (!text?.trim()) continue;
    const cleaned = withoutSuperseded(withoutExpired(text, today).text);
    if (!cleaned.trim()) continue;
    out.push({ source: file.path, kind: "memory", title: file.path, text: truncate(cleaned, MAX_RAG_DOCUMENT_CHARS), at: file.mtimeMs });
  }
  return out;
}

function readNotesDocuments(botId: string): RagDocument[] {
  let doc;
  try {
    doc = loadNotesDoc(workspaceDir(botId));
  } catch {
    return [];
  }
  const today = memoryDate();
  const out: RagDocument[] = [];
  for (const note of listNotes(doc)) {
    if (noteExpired(note, today)) continue;
    out.push({ source: `memory/notes.json · ${note.path}`, kind: "note", title: note.path, text: truncate(note.text, MAX_RAG_DOCUMENT_CHARS) });
  }
  for (const skill of listSkills(doc)) {
    out.push({ source: `memory/notes.json · skill/${skill.name}`, kind: "skill", title: skill.name, text: truncate(`${skill.description}\n\n${skill.body}`, MAX_RAG_DOCUMENT_CHARS) });
  }
  return out;
}

function readSkillDocuments(): RagDocument[] {
  let skills;
  try {
    skills = mergeSkills(loadBundledSkills(), loadUserSkills(join(DATA_DIR, "skills")));
  } catch {
    return [];
  }
  return skills.map((skill) => ({
    source: `skill/${skill.manifest.id}`,
    kind: "skill" as const,
    title: skill.manifest.name,
    text: truncate(skill.instructions, MAX_RAG_DOCUMENT_CHARS),
  }));
}

function journalText(journal: { title: string; outcome: string; steps: Array<{ tool: string; label: string; outcome: string; output?: string }>; output?: string; error?: string }): string {
  const lines = [`Run: ${journal.title}`, `Outcome: ${journal.outcome}`];
  for (const step of journal.steps) {
    const output = step.output ? `: ${step.output.slice(0, JOURNAL_STEP_CHARS)}` : "";
    lines.push(`- ${step.label} (${step.tool}) — ${step.outcome}${output}`);
  }
  if (journal.output) lines.push(`Result: ${journal.output.slice(0, JOURNAL_STEP_CHARS)}`);
  if (journal.error) lines.push(`Error: ${journal.error.slice(0, JOURNAL_STEP_CHARS)}`);
  return lines.join("\n");
}

function readJournalDocuments(botId: string): RagDocument[] {
  let journals;
  try {
    journals = new RunJournalStore().list().filter((journal) => journal.botId === botId);
  } catch {
    return [];
  }
  return journals.slice(0, MAX_RAG_JOURNALS).map((journal) => ({
    source: `run-journal/${journal.id}`,
    kind: "journal" as const,
    title: journal.title,
    text: truncate(journalText(journal), MAX_RAG_DOCUMENT_CHARS),
    at: Number.isFinite(Date.parse(journal.startedAt)) ? Date.parse(journal.startedAt) : undefined,
  }));
}

export const defaultRagReaders: RagSourceReaders = {
  memoryFiles: (botId: string) => readMemoryDocuments(botId),
  notes: (botId: string) => readNotesDocuments(botId),
  skills: () => readSkillDocuments(),
  journals: (botId: string) => readJournalDocuments(botId),
  documents: () => readDocumentDocuments(),
};

/** Every retrievable document for one bot, in source order: memory files,
 * structured notes and learned skills, skills library, run journals, then
 * parsed documents. Each reader is replaceable so tests can feed documents without touching disk. */
export function collectRagDocuments(botId: string, readers: RagSourceReaders = defaultRagReaders): RagDocument[] {
  const docs: RagDocument[] = [];
  for (const read of [readers.memoryFiles, readers.notes, readers.skills, readers.journals, readers.documents]) {
    if (!read) continue;
    try {
      docs.push(...read(botId));
    } catch {
      continue;
    }
    if (docs.length >= MAX_RAG_DOCUMENTS) break;
  }
  return docs.slice(0, MAX_RAG_DOCUMENTS);
}
