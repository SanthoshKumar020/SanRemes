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

/** Edits a saved template's name and first message in place. Blank values leave the stored value alone. */
export function updateSavedTemplate(id: string, patch: { name?: string; firstTask?: string }): SavedTemplate | undefined {
  const list = listSavedTemplates();
  const index = list.findIndex((entry) => entry.id === id);
  if (index < 0) return undefined;
  const current = list[index]!;
  const name = patch.name?.trim();
  const firstTask = patch.firstTask?.trim();
  const updated: SavedTemplate = {
    ...current,
    ...(name ? { name } : {}),
    ...(firstTask ? { firstTask } : {}),
  };
  cache = list.map((entry, i) => (i === index ? updated : entry));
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
