import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../config.ts";
import { writeFileAtomic } from "../atomic.ts";
import { MAX_SYSTEMS, sanitizeSystemInput, type SystemInput, type SystemRecord } from "../../shared/systems.ts";
import { PREBUILT_SYSTEMS } from "./prebuilt.ts";

export const SYSTEMS_FILE = "systems.json";

export interface SystemsData {
  systems: SystemRecord[];
  botDefaults: Record<string, string>;
  threadAttachments: Record<string, string>;
}

function emptyData(): SystemsData {
  return { systems: [], botDefaults: {}, threadAttachments: {} };
}

function stringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && entry) out[key] = entry;
  }
  return out;
}

function normalizeRecord(value: unknown): SystemRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const input = sanitizeSystemInput(value);
  if (!input) return undefined;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === "string" && record.id.trim() ? record.id.trim() : undefined;
  if (!id) return undefined;
  const version = typeof record.version === "number" && record.version >= 1 ? Math.floor(record.version) : 1;
  const createdAt = typeof record.createdAt === "number" ? record.createdAt : Date.now();
  const updatedAt = typeof record.updatedAt === "number" ? record.updatedAt : createdAt;
  return {
    ...input,
    id,
    builtin: record.builtin === true,
    version,
    createdAt,
    updatedAt,
  };
}

export class SystemsStore {
  private readonly file: string;
  private readonly now: () => number;
  private cache: SystemsData | null = null;
  private unreadableWarned = false;

  constructor(options: { dataDir?: string; now?: () => number } = {}) {
    this.file = join(options.dataDir ?? DATA_DIR, SYSTEMS_FILE);
    this.now = options.now ?? Date.now;
  }

  private read(): SystemsData {
    if (this.cache) return this.cache;
    let data = emptyData();
    if (existsSync(this.file)) {
      try {
        const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const record = parsed as Record<string, unknown>;
          data = {
            systems: (Array.isArray(record.systems) ? record.systems : [])
              .map((entry) => normalizeRecord(entry))
              .filter((entry): entry is SystemRecord => entry !== undefined),
            botDefaults: stringMap(record.botDefaults),
            threadAttachments: stringMap(record.threadAttachments),
          };
        }
      } catch {
        if (!this.unreadableWarned) {
          this.unreadableWarned = true;
          console.warn(`Systems file unreadable, starting empty: ${this.file}`);
        }
      }
    } else {
      const at = this.now();
      data.systems = PREBUILT_SYSTEMS.map((input) => ({
        ...input,
        id: input.id ?? randomUUID(),
        builtin: true,
        version: 1,
        createdAt: at,
        updatedAt: at,
      }));
      this.cache = data;
      this.save();
      return data;
    }
    this.cache = data;
    return data;
  }

  private save(): void {
    writeFileAtomic(this.file, `${JSON.stringify(this.read(), null, 2)}\n`);
  }

  private update(fn: (data: SystemsData) => void): void {
    fn(this.read());
    this.save();
  }

  list(): SystemRecord[] {
    return structuredClone(this.read().systems);
  }

  readDefaults(): Record<string, string> {
    return { ...this.read().botDefaults };
  }

  readAttachments(): Record<string, string> {
    return { ...this.read().threadAttachments };
  }

  get(id: string): SystemRecord | undefined {
    const found = this.read().systems.find((system) => system.id === id);
    return found ? structuredClone(found) : undefined;
  }

  create(value: unknown): SystemRecord | undefined {
    const input = sanitizeSystemInput(value);
    if (!input) return undefined;
    const data = this.read();
    if (data.systems.length >= MAX_SYSTEMS) return undefined;
    const at = this.now();
    const id = input.id && !data.systems.some((system) => system.id === input.id) ? input.id : randomUUID();
    const record: SystemRecord = { ...input, id, version: 1, createdAt: at, updatedAt: at };
    this.update((state) => {
      state.systems.push(record);
    });
    return structuredClone(record);
  }

  updateSystem(id: string, value: unknown): SystemRecord | undefined {
    const input = sanitizeSystemInput(value);
    if (!input) return undefined;
    const data = this.read();
    const index = data.systems.findIndex((system) => system.id === id);
    if (index < 0) return undefined;
    const existing = data.systems[index]!;
    const record: SystemRecord = {
      ...input,
      id: existing.id,
      builtin: existing.builtin,
      version: existing.version + 1,
      createdAt: existing.createdAt,
      updatedAt: this.now(),
    };
    this.update((state) => {
      state.systems[index] = record;
    });
    return structuredClone(record);
  }

  duplicate(id: string): SystemRecord | undefined {
    const existing = this.get(id);
    if (!existing) return undefined;
    const { id: _dropped, version: _version, createdAt: _created, updatedAt: _updated, builtin: _builtin, ...rest } = existing;
    const input: SystemInput = { ...rest, name: `${existing.name} copy` };
    return this.create(input);
  }

  remove(id: string): boolean {
    const data = this.read();
    if (!data.systems.some((system) => system.id === id)) return false;
    this.update((state) => {
      state.systems = state.systems.filter((system) => system.id !== id);
      for (const [botId, systemId] of Object.entries(state.botDefaults)) {
        if (systemId === id) delete state.botDefaults[botId];
      }
      for (const [threadId, systemId] of Object.entries(state.threadAttachments)) {
        if (systemId === id) delete state.threadAttachments[threadId];
      }
    });
    return true;
  }

  setBotDefault(botId: string, systemId: string | null): boolean {
    if (systemId !== null && !this.get(systemId)) return false;
    this.update((state) => {
      if (systemId === null) delete state.botDefaults[botId];
      else state.botDefaults[botId] = systemId;
    });
    return true;
  }

  botDefault(botId: string): SystemRecord | undefined {
    const systemId = this.read().botDefaults[botId];
    return systemId ? this.get(systemId) : undefined;
  }

  attachThread(threadId: string, systemId: string | null): boolean {
    if (systemId !== null && !this.get(systemId)) return false;
    this.update((state) => {
      if (systemId === null) delete state.threadAttachments[threadId];
      else state.threadAttachments[threadId] = systemId;
    });
    return true;
  }

  threadSystem(threadId: string): SystemRecord | undefined {
    const systemId = this.read().threadAttachments[threadId];
    return systemId ? this.get(systemId) : undefined;
  }

  resolve(botId: string, threadId: string): SystemRecord | undefined {
    return this.threadSystem(threadId) ?? this.botDefault(botId);
  }

  usage(id: string): { botDefaults: string[]; threadAttachments: string[] } {
    const data = this.read();
    return {
      botDefaults: Object.entries(data.botDefaults)
        .filter(([, systemId]) => systemId === id)
        .map(([botId]) => botId),
      threadAttachments: Object.entries(data.threadAttachments)
        .filter(([, systemId]) => systemId === id)
        .map(([threadId]) => threadId),
    };
  }
}
