// What a stalled turn leaves behind so the person can resume it instead of
// retyping it. The watchdog stops a turn that goes silent; this records the
// turn's original request, and the resume route hands back a prompt that
// re-sends it as a new turn. The new turn reads the full transcript —
// including everything the stalled turn already did and the stall notice —
// so resume means "continue from the conversation so far", not "start over".
// One record per thread: a second stall in the same thread replaces the
// first. The file is capped; old records drop off.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "../atomic.ts";
import type { StallReason } from "../turn-watchdog.ts";

export const STALLED_FILE = "stalled.json";
export const STALLED_DIR = "turns";
export const MAX_STALLED_TURNS = 50;
export const MAX_RESUME_TEXT = 4000;

export interface StalledTurn {
  threadId: string;
  botId: string;
  turnId?: string;
  /** The person's own message that started the stalled turn. */
  userText: string;
  stalledAt: string;
  /** How long the turn was silent before the watchdog stopped it. */
  silentMs: number;
  reason: StallReason;
}

function stalledFileFor(dataDir: string): string {
  return join(dataDir, STALLED_DIR, STALLED_FILE);
}

function readStalled(dataDir: string): StalledTurn[] {
  const file = stalledFileFor(dataDir);
  if (!existsSync(file)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is StalledTurn =>
      !!entry && typeof entry === "object" && !Array.isArray(entry)
      && typeof (entry as StalledTurn).threadId === "string"
      && typeof (entry as StalledTurn).botId === "string"
      && typeof (entry as StalledTurn).userText === "string"
      && typeof (entry as StalledTurn).stalledAt === "string"
      && typeof (entry as StalledTurn).silentMs === "number"
      && ((entry as StalledTurn).reason === "silent" || (entry as StalledTurn).reason === "engine-exited" || (entry as StalledTurn).reason === "server-error"));
  } catch {
    return [];
  }
}

function saveStalled(dataDir: string, stalled: StalledTurn[]): void {
  mkdirSync(join(dataDir, STALLED_DIR), { recursive: true });
  writeFileAtomic(stalledFileFor(dataDir), `${JSON.stringify(stalled.slice(-MAX_STALLED_TURNS), null, 2)}\n`);
}

/** Records a stalled turn, replacing any earlier stall in the same thread.
 * Returns false when there is no user text to resume from, or when the
 * record could not be written: a stalled turn is already reported to the
 * person, and a missing resume record must not break the watchdog's sweep. */
export function recordStalledTurn(dataDir: string, record: Omit<StalledTurn, "userText"> & { userText: string }): boolean {
  const userText = record.userText.trim().slice(0, MAX_RESUME_TEXT);
  if (!userText) return false;
  try {
    const stalled = readStalled(dataDir).filter((entry) => entry.threadId !== record.threadId);
    stalled.push({ ...record, userText });
    saveStalled(dataDir, stalled);
    return true;
  } catch {
    return false;
  }
}

export function listStalledTurns(dataDir: string): StalledTurn[] {
  return readStalled(dataDir);
}

/** Removes the record for a thread; false when there was none. */
export function dismissStalledTurn(dataDir: string, threadId: string): boolean {
  const stalled = readStalled(dataDir);
  if (!stalled.some((entry) => entry.threadId === threadId)) return false;
  saveStalled(dataDir, stalled.filter((entry) => entry.threadId !== threadId));
  return true;
}

/** Takes the record for a thread — read and remove it — for a resume. */
export function takeStalledTurn(dataDir: string, threadId: string): StalledTurn | undefined {
  const stalled = readStalled(dataDir);
  const found = stalled.find((entry) => entry.threadId === threadId);
  if (!found) return undefined;
  saveStalled(dataDir, stalled.filter((entry) => entry.threadId !== threadId));
  return found;
}

/** The message that resumes a stalled turn: the stall, in the bot's own
 * words, then the person's original request. Sent as a new user message in
 * the same thread, it starts a fresh turn that reads the whole transcript. */
export function resumePrompt(stalled: StalledTurn): string {
  const minutes = Math.max(1, Math.round(stalled.silentMs / 60_000));
  const why = stalled.reason === "engine-exited"
    ? "its engine process had exited"
    : stalled.reason === "server-error"
      ? "the server hit an error"
      : `it went quiet for ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return `[Resume a stalled turn: the turn below was stopped because ${why}. Continue it from the conversation so far; do not repeat work already done.]\n\n${stalled.userText}`;
}
