// Recorded workspace activity: only events the server itself saw — a file
// view, a proposal opened or decided, a test or command run, a comment —
// newest first, capped so the file stays small. There is no live feed here;
// the view polls this and labels it activity, not live cursors.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { WorkspaceActivityAction, WorkspaceActivityEvent } from "../../shared/workspace.ts";
import { writeFileAtomic } from "../atomic.ts";

const FILE = "workspace-activity.json";
const MAX_EVENTS = 200;
export const MAX_ACTIVITY_LIST = 20;

export interface WorkspaceActivityStoreDeps {
  dataDir: string;
  now?: () => number;
}

type StoredEvent = WorkspaceActivityEvent & { companyId: string };

interface StoredFile {
  events: StoredEvent[];
}

const emptyFile = (): StoredFile => ({ events: [] });

function isEvent(value: unknown): value is StoredEvent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<StoredEvent>;
  return typeof record.id === "string" && typeof record.companyId === "string" && typeof record.actor === "string"
    && typeof record.action === "string" && typeof record.detail === "string" && typeof record.at === "number";
}

function publicEvent(event: StoredEvent): WorkspaceActivityEvent {
  return { id: event.id, at: event.at, actor: event.actor, action: event.action, detail: event.detail };
}

export class WorkspaceActivityStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: WorkspaceActivityStoreDeps) {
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
    const file = parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as StoredFile).events)
      && (parsed as StoredFile).events.every(isEvent)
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

  record(companyId: string, actor: string, action: WorkspaceActivityAction, detail: string): WorkspaceActivityEvent {
    const event: StoredEvent = { id: randomUUID(), at: this.now(), actor, action, detail, companyId };
    const file = this.read();
    file.events.push(event);
    if (file.events.length > MAX_EVENTS) file.events.splice(0, file.events.length - MAX_EVENTS);
    this.write(file);
    return publicEvent(event);
  }

  list(companyId: string, limit: number = MAX_ACTIVITY_LIST): WorkspaceActivityEvent[] {
    return this.read().events
      .filter((event) => event.companyId === companyId)
      .sort((a, b) => b.at - a.at)
      .slice(0, limit)
      .map(publicEvent);
  }
}
