import { useEffect, useState } from "react";

import type { OutcomeTemplate, TemplateInput } from "@/lib/outcome-templates";
import { api } from "@/state/store";

/** A successful run, saved as a repeatable job: its instructions, its bot, and its input checklist — by
 * kind only. Never the original files, their contents, their paths, or any secret. */
export interface SavedTemplate {
  id: string;
  name: string;
  kind: "bot" | "system";
  targetId: string;
  firstTask: string;
  does?: string;
  outcome: string;
  inputs: TemplateInput[];
  sourceTemplateId: string;
  createdAt: number;
}

/** The browser key the templates used to live under: read once to move them to the server, then dropped. */
const LEGACY_KEY = "sanremes.savedTemplates.v1";

/** The server's list, as last read: null until the first fetch lands. Writes update it at once and
 * reach the server behind them, so saving and deleting stay synchronous for their callers. */
let cache: SavedTemplate[] | null = null;
let fetching: Promise<void> | null = null;
let migrated = false;

const listeners = new Set<() => void>();
function notify(): void {
  for (const listener of listeners) listener();
}

export function onSavedTemplatesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The saved templates, live: saving or deleting one anywhere refreshes every list. */
export function useSavedTemplates(): SavedTemplate[] {
  const [saved, setSaved] = useState<SavedTemplate[]>(() => listSavedTemplates());
  useEffect(() => {
    const refresh = () => setSaved(listSavedTemplates());
    const off = onSavedTemplatesChanged(refresh);
    void refreshSavedTemplates();
    return off;
  }, []);
  return saved;
}

function isSavedTemplate(value: unknown): value is SavedTemplate {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === "string"
    && typeof candidate.name === "string"
    && (candidate.kind === "bot" || candidate.kind === "system")
    && typeof candidate.targetId === "string"
    && typeof candidate.firstTask === "string"
    && typeof candidate.outcome === "string"
    && Array.isArray(candidate.inputs)
    && typeof candidate.sourceTemplateId === "string"
    && typeof candidate.createdAt === "number";
}

/** Moves templates saved in this browser before the server kept them: only the ones the server
 * does not already have, and only once. The browser copy is dropped once they are all up. */
async function migrateLegacyTemplates(): Promise<void> {
  if (migrated) return;
  migrated = true;
  let local: SavedTemplate[];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "[]");
    local = Array.isArray(parsed) ? parsed.filter(isSavedTemplate) : [];
  } catch {
    local = [];
  }
  if (!local.length) {
    try { localStorage.removeItem(LEGACY_KEY); } catch { /* a locked browser keeps its own copy */ }
    return;
  }
  const missing = local.filter((entry) => !(cache ?? []).some((kept) => kept.sourceTemplateId === entry.sourceTemplateId));
  let stored = true;
  for (const entry of missing) {
    try {
      await api("/api/saved-templates", { method: "POST", body: JSON.stringify(entry) });
    } catch {
      stored = false;
    }
  }
  if (stored) {
    try { localStorage.removeItem(LEGACY_KEY); } catch { /* a locked browser keeps its own copy */ }
    if (missing.length) await refreshSavedTemplates(true);
  }
}

/** Reads the server's list into the cache. One fetch at a time; a failed read keeps the last list. */
export function refreshSavedTemplates(force = false): Promise<void> {
  if (fetching && !force) return fetching;
  const run = (async () => {
    try {
      const answer = await api<{ templates: unknown }>("/api/saved-templates");
      cache = Array.isArray(answer?.templates) ? answer.templates.filter(isSavedTemplate) : [];
      notify();
      await migrateLegacyTemplates();
    } catch {
      /* the server is down: this session keeps the last list, or none */
    }
  })();
  fetching = run;
  return run.finally(() => { if (fetching === run) fetching = null; });
}

export function listSavedTemplates(): SavedTemplate[] {
  return cache ? [...cache] : [];
}

/** The prompt actually sent for a job: the thread's first user message, with the run's attachment
 * references stripped so the saved copy re-runs cleanly against new inputs. */
export function firstSentPrompt(messages: readonly { role: string; text?: string | null }[]): string | undefined {
  const first = messages.find((message) => message.role === "user" && (message.text ?? "").trim());
  if (!first?.text) return undefined;
  const prompt = first.text
    .replace(/<attached-(?:file|image)[^>]*\/>/g, "")
    .replace(/<pasted-text[^>]*>[\s\S]*?<\/pasted-text>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return prompt || undefined;
}

/** Saves a template as a repeatable job. A template whose first step names its bundled sample is saved
 * with the no-sample step instead, so the saved job asks for the person's own file. Saving the same
 * template again replaces the earlier copy. */
export function saveTemplateFromOutcome(
  template: OutcomeTemplate,
  overrides?: { firstTask?: string; name?: string },
): SavedTemplate {
  const saved: SavedTemplate = {
    id: `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: overrides?.name?.trim() || template.name,
    kind: template.kind,
    targetId: template.targetId,
    firstTask: overrides?.firstTask?.trim() || (template.firstTaskWithoutSample ?? template.firstTask),
    does: template.does,
    outcome: template.outcome,
    inputs: (template.inputs ?? []).map((input) => ({ ...input })),
    sourceTemplateId: template.id,
    createdAt: Date.now(),
  };
  cache = [saved, ...(cache ?? []).filter((entry) => entry.sourceTemplateId !== template.id)];
  notify();
  try {
    void api("/api/saved-templates", { method: "POST", body: JSON.stringify(saved) }).catch(() => {
      /* the server is down: the template stays for this session, and the next load refetches */
    });
  } catch {
    /* the request never left: same as a failed send */
  }
  return saved;
}

export function deleteSavedTemplate(id: string): void {
  cache = (cache ?? []).filter((entry) => entry.id !== id);
  notify();
  try {
    void api(`/api/saved-templates/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {
      /* the server is down: the template stays deleted for this session */
    });
  } catch {
    /* the request never left: same as a failed send */
  }
}

function isTemplateInput(value: unknown): value is TemplateInput {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === "string" && candidate.id.length > 0
    && (candidate.kind === "file" || candidate.kind === "folder" || candidate.kind === "app")
    && typeof candidate.label === "string" && candidate.label.length > 0
    && (candidate.app === undefined || typeof candidate.app === "string")
    && (candidate.required === undefined || typeof candidate.required === "boolean");
}

export interface SavedTemplatePatch {
  name?: string;
  firstTask?: string;
  outcome?: string;
  does?: string;
  inputs?: TemplateInput[];
}

/** Edits a saved job in place: its name, opening step, outcome, description or inputs. A blank name,
 * opening step or outcome, or a malformed input, leaves the saved job untouched and returns null. */
export function updateSavedTemplate(id: string, patch: SavedTemplatePatch): SavedTemplate | null {
  const saved = listSavedTemplates();
  const index = saved.findIndex((entry) => entry.id === id);
  if (index < 0) return null;
  if (patch.name !== undefined && patch.name.trim().length === 0) return null;
  if (patch.firstTask !== undefined && patch.firstTask.trim().length === 0) return null;
  if (patch.outcome !== undefined && patch.outcome.trim().length === 0) return null;
  if (patch.inputs !== undefined && !patch.inputs.every(isTemplateInput)) return null;
  const updated: SavedTemplate = {
    ...saved[index]!,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.firstTask !== undefined ? { firstTask: patch.firstTask.trim() } : {}),
    ...(patch.outcome !== undefined ? { outcome: patch.outcome.trim() } : {}),
    ...(patch.does !== undefined ? { does: patch.does } : {}),
    ...(patch.inputs !== undefined ? { inputs: patch.inputs.map((input) => ({ ...input })) } : {}),
  };
  cache = saved.map((entry, i) => (i === index ? updated : entry));
  notify();
  try {
    void api("/api/saved-templates", { method: "POST", body: JSON.stringify(updated) }).catch(() => {
      /* the server is down: the edit stays for this session, and the next load refetches */
    });
  } catch {
    /* the request never left: same as a failed send */
  }
  return updated;
}

/** A saved job as a file others can import: its instructions, bot and inputs — never files, paths or secrets. */
export const SAVED_TEMPLATE_EXPORT_VERSION = 1;

export interface SavedTemplateExport {
  format: "sanremes.saved-template";
  version: typeof SAVED_TEMPLATE_EXPORT_VERSION;
  template: SavedTemplate;
}

export function exportSavedTemplate(saved: SavedTemplate): string {
  return JSON.stringify({ format: "sanremes.saved-template", version: SAVED_TEMPLATE_EXPORT_VERSION, template: saved } satisfies SavedTemplateExport, null, 2);
}

/** Reads a shared template file: wrong format, wrong version, or a malformed job throws. */
export function parseSavedTemplateExport(text: string): SavedTemplate {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("not a template file");
  }
  if (typeof parsed !== "object" || parsed === null) throw new Error("not a template file");
  const candidate = parsed as Record<string, unknown>;
  if (candidate.format !== "sanremes.saved-template" || candidate.version !== SAVED_TEMPLATE_EXPORT_VERSION) {
    throw new Error("not a template file");
  }
  if (!isSavedTemplate(candidate.template)) throw new Error("not a template file");
  return candidate.template;
}

/** Imports a shared template file as a saved job: a fresh id, saved now, replacing any earlier copy of
 * the same job. */
export function importSavedTemplate(text: string): SavedTemplate {
  const template = parseSavedTemplateExport(text);
  const saved: SavedTemplate = {
    ...template,
    inputs: template.inputs.map((input) => ({ ...input })),
    id: `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  const kept = listSavedTemplates().filter((entry) => entry.sourceTemplateId !== saved.sourceTemplateId);
  cache = [saved, ...kept];
  notify();
  try {
    void api("/api/saved-templates", { method: "POST", body: JSON.stringify(saved) }).catch(() => {
      /* the server is down: the import stays for this session, and the next load refetches */
    });
  } catch {
    /* the request never left: same as a failed send */
  }
  return saved;
}

/** Puts a saved job on this device as a `.sanremes-template.json` download. */
export function downloadSavedTemplate(saved: SavedTemplate): void {
  const url = URL.createObjectURL(new Blob([exportSavedTemplate(saved)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${saved.name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "template"}.sanremes-template.json`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** A saved template as a job card: the same shape as an outcome template, so it starts the same way. */
export function savedAsOutcomeTemplate(saved: SavedTemplate): OutcomeTemplate {
  return {
    id: saved.id,
    name: saved.name,
    outcome: saved.outcome,
    kind: saved.kind,
    targetId: saved.targetId,
    firstTask: saved.firstTask,
    does: saved.does,
    inputs: saved.inputs,
  };
}
