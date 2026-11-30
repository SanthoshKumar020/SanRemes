// Saved templates, in <data>/saved-templates.json: the server copy every list reads.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "./config.ts";
import { writeFileAtomic } from "./atomic.ts";

export const SAVED_TEMPLATES_FILE = "saved-templates.json";
const MAX_TEMPLATES = 200;

export interface SavedTemplateRecord {
  id: string;
  name: string;
  kind: "bot" | "system";
  targetId: string;
  firstTask: string;
  does?: string;
  outcome: string;
  inputs: Array<{ id: string; kind: string; label: string }>;
  sourceTemplateId: string;
  createdAt: number;
}

function normalizeInput(value: unknown): { id: string; kind: string; label: string } | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !record.id.trim()) return undefined;
  if (typeof record.kind !== "string" || !record.kind.trim()) return undefined;
  if (typeof record.label !== "string" || !record.label.trim()) return undefined;
  return { id: record.id, kind: record.kind, label: record.label };
}

export function normalizeSavedTemplate(value: unknown): SavedTemplateRecord | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !/^[\w-]{1,128}$/.test(record.id)) return undefined;
  if (typeof record.name !== "string" || !record.name.trim()) return undefined;
  if (record.kind !== "bot" && record.kind !== "system") return undefined;
  if (typeof record.targetId !== "string" || !record.targetId.trim()) return undefined;
  if (typeof record.firstTask !== "string" || !record.firstTask.trim()) return undefined;
  if (typeof record.outcome !== "string" || !record.outcome.trim()) return undefined;
  if (!Array.isArray(record.inputs)) return undefined;
  if (typeof record.sourceTemplateId !== "string" || !record.sourceTemplateId.trim()) return undefined;
  if (typeof record.createdAt !== "number") return undefined;
  return {
    id: record.id,
    name: record.name,
    kind: record.kind,
    targetId: record.targetId,
    firstTask: record.firstTask,
    ...(typeof record.does === "string" ? { does: record.does } : {}),
    outcome: record.outcome,
    inputs: record.inputs.map(normalizeInput).filter((input): input is { id: string; kind: string; label: string } => input !== undefined),
    sourceTemplateId: record.sourceTemplateId,
    createdAt: record.createdAt,
  };
}

export class SavedTemplatesStore {
  private readonly file: string;
  private cache: SavedTemplateRecord[] | null = null;

  constructor(options: { dataDir?: string } = {}) {
    this.file = join(options.dataDir ?? DATA_DIR, SAVED_TEMPLATES_FILE);
  }

  private read(): SavedTemplateRecord[] {
    if (this.cache) return this.cache;
    let templates: SavedTemplateRecord[] = [];
    if (existsSync(this.file)) {
      try {
        const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
        if (Array.isArray(parsed)) {
          templates = parsed.map(normalizeSavedTemplate)
            .filter((template): template is SavedTemplateRecord => template !== undefined);
        }
      } catch {
        templates = [];
      }
    }
    this.cache = templates;
    return templates;
  }

  private save(): void {
    writeFileAtomic(this.file, `${JSON.stringify(this.read(), null, 2)}\n`);
  }

  list(): SavedTemplateRecord[] {
    return structuredClone(this.read());
  }

  /** Saves a template as a repeatable job. Saving the same template again replaces the earlier copy. */
  saveTemplate(value: unknown): SavedTemplateRecord | undefined {
    const template = normalizeSavedTemplate(value);
    if (!template) return undefined;
    const kept = this.read().filter((entry) => entry.sourceTemplateId !== template.sourceTemplateId);
    this.cache = [template, ...kept].slice(0, MAX_TEMPLATES);
    this.save();
    return structuredClone(template);
  }

  delete(id: string): boolean {
    const kept = this.read().filter((entry) => entry.id !== id);
    if (kept.length === this.read().length) return false;
    this.cache = kept;
    this.save();
    return true;
  }
}
