// A bot's goals, in <data>/goals.json beside systems.json.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "../config.ts";
import { writeFileAtomic } from "../atomic.ts";
import type { Goal, GoalStatus } from "../../shared/goals.ts";

export const GOALS_FILE = "goals.json";
const MAX_GOALS_PER_BOT = 200;
const MAX_TITLE_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 2_000;

type GoalsData = Record<string, Goal[]>;

const isStatus = (value: unknown): value is GoalStatus =>
  value === "active" || value === "done" || value === "paused";

function normalizeGoal(value: unknown): Goal | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id.trim()) return undefined;
  if (typeof record.title !== "string" || !record.title.trim()) return undefined;
  if (!isStatus(record.status)) return undefined;
  if (typeof record.createdAt !== "number" || typeof record.updatedAt !== "number") return undefined;
  return {
    id: record.id,
    title: record.title.trim().slice(0, MAX_TITLE_CHARS),
    ...(typeof record.description === "string" && record.description.trim()
      ? { description: record.description.trim().slice(0, MAX_DESCRIPTION_CHARS) }
      : {}),
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class GoalsStore {
  private readonly file: string;
  private readonly now: () => number;
  private cache: GoalsData | null = null;

  constructor(options: { dataDir?: string; now?: () => number } = {}) {
    this.file = join(options.dataDir ?? DATA_DIR, GOALS_FILE);
    this.now = options.now ?? Date.now;
  }

  private read(): GoalsData {
    if (this.cache) return this.cache;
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
    return data;
  }

  private save(): void {
    writeFileAtomic(this.file, `${JSON.stringify(this.read(), null, 2)}\n`);
  }

  list(botId: string): Goal[] {
    return structuredClone(this.read()[botId] ?? []);
  }

  create(botId: string, value: unknown): Goal | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const record = value as Record<string, unknown>;
    if (typeof record.title !== "string" || !record.title.trim()) return undefined;
    if (record.status !== undefined && !isStatus(record.status)) return undefined;
    if (record.description !== undefined && typeof record.description !== "string") return undefined;
    const data = this.read();
    const goals = data[botId] ?? [];
    if (goals.length >= MAX_GOALS_PER_BOT) return undefined;
    const at = this.now();
    const goal: Goal = {
      id: randomUUID(),
      title: record.title.trim().slice(0, MAX_TITLE_CHARS),
      ...(typeof record.description === "string" && record.description.trim()
        ? { description: record.description.trim().slice(0, MAX_DESCRIPTION_CHARS) }
        : {}),
      status: isStatus(record.status) ? record.status : "active",
      createdAt: at,
      updatedAt: at,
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
    data[botId] = goals.map((goal, at) => (at === index ? updated : goal));
    this.save();
    return structuredClone(updated);
  }
}
