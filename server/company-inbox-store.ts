// The founder's triage decisions on company inbox items, in one JSON file
// next to companies.json (`company-inbox.json`). Snooze hides an item until a
// time; done hides it for good. Expired snoozes return to the list on read,
// so nothing is ever lost by snoozing it.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SnoozedState } from "./company-cockpit.ts";
import { writeFileAtomic } from "./atomic.ts";

const FILE = "company-inbox.json";

export interface CompanyInboxStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  snoozed: SnoozedState;
}

const emptyFile = (): StoredFile => ({ snoozed: {} });

const isState = (value: unknown): value is SnoozedState => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every((entry) =>
    Boolean(entry) && typeof entry === "object" && !Array.isArray(entry)
    && ((entry as { state?: unknown }).state === "snoozed" || (entry as { state?: unknown }).state === "done")
    && ((entry as { until?: unknown }).until === null || typeof (entry as { until?: unknown }).until === "number"));
};

export class CompanyInboxStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: CompanyInboxStoreDeps) {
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
      && isState((parsed as StoredFile).snoozed)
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

  state(): SnoozedState {
    return structuredClone(this.read().snoozed);
  }

  snooze(itemId: string, until: number | null): SnoozedState {
    const file = this.read();
    file.snoozed[itemId] = { state: "snoozed", until };
    this.write(file);
    return structuredClone(file.snoozed);
  }

  markDone(itemId: string): SnoozedState {
    const file = this.read();
    file.snoozed[itemId] = { state: "done", until: null };
    this.write(file);
    return structuredClone(file.snoozed);
  }

  clear(itemId: string): SnoozedState {
    const file = this.read();
    delete file.snoozed[itemId];
    this.write(file);
    return structuredClone(file.snoozed);
  }

  prune(now?: number): SnoozedState {
    const at = now ?? this.now();
    const file = this.read();
    for (const [id, entry] of Object.entries(file.snoozed)) {
      if (entry.state === "snoozed" && entry.until !== null && entry.until <= at) delete file.snoozed[id];
    }
    this.write(file);
    return structuredClone(file.snoozed);
  }
}
