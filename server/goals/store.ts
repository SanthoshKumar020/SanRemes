// A bot's goals, in <data>/goals.json beside systems.json.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "../config.ts";
import { writeFileAtomic } from "../atomic.ts";
import type { Goal, GoalStatus } from "../../shared/goals.ts";

export const GOALS_FILE = "goals.json";
const MAX_GOALS_PER_BOT = 200;
const MAX_TITLE_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 2_000;
const MAX_ID_CHARS = 128;
const MAX_RECAP_CHARS = 500;

type GoalsData = Record<string, Goal[]>;

const isStatus = (value: unknown): value is GoalStatus =>
  value === "active" || value === "done" || value === "paused";

const cleanId = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_ID_CHARS) : undefined;

function normalizeGoal(value: unknown): Goal | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id.trim()) return undefined;
  if (typeof record.title !== "string" || !record.title.trim()) return undefined;
  if (!isStatus(record.status)) return undefined;
  if (typeof record.createdAt !== "number" || typeof record.updatedAt !== "number") return undefined;
  const threadId = cleanId(record.threadId);
  const runId = cleanId(record.runId);
  return {
    id: record.id,
    title: record.title.trim().slice(0, MAX_TITLE_CHARS),
    ...(typeof record.description === "string" && record.description.trim()
      ? { description: record.description.trim().slice(0, MAX_DESCRIPTION_CHARS) }
      : {}),
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(threadId ? { threadId } : {}),
    ...(runId ? { runId } : {}),
    ...(typeof record.recap === "string" && record.recap.trim()
      ? { recap: record.recap.trim().slice(0, MAX_RECAP_CHARS) }
      : {}),
  };
}

export class GoalsStore {
  private readonly file: string;
  private readonly now: () => number;
  private cache: GoalsData | null = null;
  private cacheMtimeMs = -1;

  constructor(options: { dataDir?: string; now?: () => number } = {}) {
    this.file = join(options.dataDir ?? DATA_DIR, GOALS_FILE);
    this.now = options.now ?? Date.now;
  }

  // More than one store can hold this file (the routes table and the
  // sustained-goal registry each keep one): re-read when another writer
  // changed it, so a save never overwrites a goal it never saw.
  private read(): GoalsData {
    let mtimeMs = -1;
    try {
      mtimeMs = statSync(this.file).mtimeMs;
    } catch {
      mtimeMs = -1;
    }
    if (this.cache && mtimeMs === this.cacheMtimeMs) return this.cache;
    let data: GoalsData = {};
    if (existsSync(this.file)) {
      try {
        const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          for (const [botId, entries] of Object.entries(parsed as Record<string, unknown>)) {
            if (!Array.isArray(entries)) continue;
            const goals = entries.map(normalizeGoal).filter((goal): goal is Goal => goal !== undefined);
            if (goals.length) data[botId] = goals;
          }
        }
      } catch {
        data = {};
      }
    }
    this.cache = data;
    this.cacheMtimeMs = mtimeMs;
    return data;
  }

  private save(): void {
    writeFileAtomic(this.file, `${JSON.stringify(this.read(), null, 2)}\n`);
    this.cache = null;
    this.cacheMtimeMs = -1;
  }

  list(botId: string): Goal[] {
    return structuredClone(this.read()[botId] ?? []);
  }

  /** The thread's active sustained goal, if one is registered. */
  activeForThread(botId: string, threadId: string): Goal | undefined {
    const found = this.read()[botId]?.find((goal) => goal.status === "active" && goal.threadId === threadId);
    return found ? structuredClone(found) : undefined;
  }

  create(botId: string, value: unknown): Goal | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const record = value as Record<string, unknown>;
    if (typeof record.title !== "string" || !record.title.trim()) return undefined;
    if (record.status !== undefined && !isStatus(record.status)) return undefined;
    if (record.description !== undefined && typeof record.description !== "string") return undefined;
    if (record.threadId !== undefined && cleanId(record.threadId) === undefined) return undefined;
    if (record.runId !== undefined && cleanId(record.runId) === undefined) return undefined;
    if (record.recap !== undefined && typeof record.recap !== "string") return undefined;
    const data = this.read();
    const goals = data[botId] ?? [];
    if (goals.length >= MAX_GOALS_PER_BOT) return undefined;
    const at = this.now();
    const threadId = cleanId(record.threadId);
    const runId = cleanId(record.runId);
    const goal: Goal = {
      id: randomUUID(),
      title: record.title.trim().slice(0, MAX_TITLE_CHARS),
      ...(typeof record.description === "string" && record.description.trim()
        ? { description: record.description.trim().slice(0, MAX_DESCRIPTION_CHARS) }
        : {}),
      status: isStatus(record.status) ? record.status : "active",
      createdAt: at,
      updatedAt: at,
      ...(threadId ? { threadId } : {}),
      ...(runId ? { runId } : {}),
      ...(typeof record.recap === "string" && record.recap.trim()
        ? { recap: record.recap.trim().slice(0, MAX_RECAP_CHARS) }
        : {}),
    };
    data[botId] = [...goals, goal];
    this.save();
    return structuredClone(goal);
  }

  update(botId: string, id: string, value: unknown): Goal | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const record = value as Record<string, unknown>;
    if (record.title !== undefined && (typeof record.title !== "string" || !record.title.trim())) return undefined;
    if (record.status !== undefined && !isStatus(record.status)) return undefined;
    if (record.description !== undefined && typeof record.description !== "string") return undefined;
    if (record.threadId !== undefined && record.threadId !== null && cleanId(record.threadId) === undefined) return undefined;
    if (record.runId !== undefined && record.runId !== null && cleanId(record.runId) === undefined) return undefined;
    if (record.recap !== undefined && record.recap !== null && typeof record.recap !== "string") return undefined;
    const data = this.read();
    const goals = data[botId] ?? [];
    const index = goals.findIndex((goal) => goal.id === id);
    if (index < 0) return undefined;
    const existing = goals[index]!;
    const updated: Goal = {
      ...existing,
      ...(typeof record.title === "string" ? { title: record.title.trim().slice(0, MAX_TITLE_CHARS) } : {}),
      ...(isStatus(record.status) ? { status: record.status } : {}),
      updatedAt: this.now(),
    };
    if (record.description !== undefined) {
      if (record.description.trim()) updated.description = record.description.trim().slice(0, MAX_DESCRIPTION_CHARS);
      else delete updated.description;
    }
    if (record.threadId !== undefined) {
      const threadId = cleanId(record.threadId);
      if (threadId) updated.threadId = threadId;
      else delete updated.threadId;
    }
    if (record.runId !== undefined) {
      const runId = cleanId(record.runId);
      if (runId) updated.runId = runId;
      else delete updated.runId;
    }
    if (record.recap !== undefined) {
      if (typeof record.recap === "string" && record.recap.trim()) updated.recap = record.recap.trim().slice(0, MAX_RECAP_CHARS);
      else delete updated.recap;
    }
    data[botId] = goals.map((goal, at) => (at === index ? updated : goal));
    this.save();
    return structuredClone(updated);
  }

  /** Closes a goal with an honest recap of what happened; a no-op for an unknown id. */
  complete(botId: string, id: string, recap: string): Goal | undefined {
    return this.update(botId, id, { status: "done", recap });
  }
}
