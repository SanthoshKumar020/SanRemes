/** The renderer's calls for run journals: list, read, record, replay, delete.
 * Every payload is parsed against the shared wire shapes; anything else is
 * not a journal list. */
import { api } from "../state/api";
import {
  parseRunJournal,
  parseRunJournalListRow,
  type RunJournal,
  type RunJournalListRow,
} from "../../shared/run-journals";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const BAD_SHAPE = "The run journals came back in a shape this page does not understand.";

/** Stored journals, newest first, with ended routine runs not journaled yet. */
export async function listRunJournals(): Promise<RunJournalListRow[]> {
  const value: unknown = await api("/api/run-journals");
  if (!isRecord(value) || !Array.isArray(value.journals)) throw new Error(BAD_SHAPE);
  const rows = value.journals.map(parseRunJournalListRow).filter((row): row is RunJournalListRow => row !== null);
  if (rows.length !== value.journals.length) throw new Error(BAD_SHAPE);
  return rows;
}

/** One journal, with its replay's live diff when a replay has finished. */
export async function getRunJournal(id: string): Promise<RunJournal> {
  const value: unknown = await api(`/api/run-journals/${encodeURIComponent(id)}`);
  if (!isRecord(value)) throw new Error(BAD_SHAPE);
  const journal = parseRunJournal(value.journal);
  if (!journal) throw new Error(BAD_SHAPE);
  return journal;
}

/** Record a journal for an ended routine run. */
export async function recordRunJournal(runId: string): Promise<RunJournal> {
  const value: unknown = await api("/api/run-journals/record", { method: "POST", body: JSON.stringify({ runId }) });
  if (!isRecord(value)) throw new Error(BAD_SHAPE);
  const journal = parseRunJournal(value.journal);
  if (!journal) throw new Error(BAD_SHAPE);
  return journal;
}

/** Replay a journal: a new turn re-runs its steps in the run's thread. */
export async function replayRunJournal(id: string): Promise<RunJournal> {
  const value: unknown = await api(`/api/run-journals/${encodeURIComponent(id)}/replay`, { method: "POST" });
  if (!isRecord(value)) throw new Error(BAD_SHAPE);
  const journal = parseRunJournal(value.journal);
  if (!journal) throw new Error(BAD_SHAPE);
  return journal;
}

export async function deleteRunJournal(id: string): Promise<void> {
  await api(`/api/run-journals/${encodeURIComponent(id)}`, { method: "DELETE" });
}
