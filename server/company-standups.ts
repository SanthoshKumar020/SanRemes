// Standup records live in one JSON file next to companies.json
// (`standups.json`): a scheduled digest per company per day, generated from
// department state and reviewed by the founder in under a minute. There is
// no meeting room to join — the digest is the standup.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { StandupDigest, StandupRecord } from "../shared/company-cockpit.ts";
import { writeFileAtomic } from "./atomic.ts";

const FILE = "standups.json";

export interface StandupStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  standups: StandupRecord[];
}

const emptyFile = (): StoredFile => ({ standups: [] });

const isRecord = (value: unknown): value is StandupRecord => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<StandupRecord>;
  return typeof record.id === "string" && typeof record.companyId === "string"
    && typeof record.date === "string" && typeof record.scheduledFor === "number"
    && (record.status === "scheduled" || record.status === "ready" || record.status === "approved");
};

export class StandupStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: StandupStoreDeps) {
    this.dir = deps.dataDir;
    this.now = deps.now ?? Date.now;
  }

  private path(): string {
    return join(this.dir, FILE);
  }

  private read(): StoredFile {
    if (this.cache) return this.cache;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(readFileSync(this.path(), "utf8")) as unknown;
    } catch {
      parsed = null;
    }
    const file = parsed && typeof parsed === "object" && !Array.isArray(parsed)
      && Array.isArray((parsed as StoredFile).standups)
      && (parsed as StoredFile).standups.every(isRecord)
      ? (parsed as StoredFile)
      : emptyFile();
    this.cache = file;
    return file;
  }

  private write(file: StoredFile): void {
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.path(), `${JSON.stringify(file, null, 2)}\n`);
    this.cache = file;
  }

  list(companyId: string): StandupRecord[] {
    return this.read().standups
      .filter((entry) => entry.companyId === companyId)
      .sort((a, b) => b.scheduledFor - a.scheduledFor)
      .map((entry) => structuredClone(entry));
  }

  get(companyId: string, id: string): StandupRecord | null {
    const found = this.read().standups.find((entry) => entry.companyId === companyId && entry.id === id);
    return found ? structuredClone(found) : null;
  }

  schedule(companyId: string, date: string, scheduledFor: number): StandupRecord {
    const file = this.read();
    const existing = file.standups.find((entry) => entry.companyId === companyId && entry.date === date);
    if (existing) return structuredClone(existing);
    const record: StandupRecord = { id: randomUUID(), companyId, date, scheduledFor, status: "scheduled" };
    file.standups.push(record);
    this.write(file);
    return structuredClone(record);
  }

  markReady(companyId: string, id: string, digest: StandupDigest): StandupRecord | { error: string } {
    const file = this.read();
    const record = file.standups.find((entry) => entry.companyId === companyId && entry.id === id);
    if (!record) return { error: "no such standup" };
    record.digest = structuredClone(digest);
    record.status = "ready";
    this.write(file);
    return structuredClone(record);
  }

  approve(companyId: string, id: string): StandupRecord | { error: string } {
    const file = this.read();
    const record = file.standups.find((entry) => entry.companyId === companyId && entry.id === id);
    if (!record) return { error: "no such standup" };
    if (record.status === "approved") return structuredClone(record);
    record.status = "approved";
    record.reviewedAt = this.now();
    this.write(file);
    return structuredClone(record);
  }
}
