import { useEffect, useState } from "react";

import type { OutcomeTemplate, TemplateInput } from "@/lib/outcome-templates";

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

const KEY = "sanremes.savedTemplates.v1";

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
  useEffect(() => onSavedTemplatesChanged(() => setSaved(listSavedTemplates())), []);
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

export function listSavedTemplates(): SavedTemplate[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSavedTemplate);
  } catch {
    return [];
  }
}

/** Saves a template as a repeatable job. A template whose first step names its bundled sample is saved
 * with the no-sample step instead, so the saved job asks for the person's own file. Saving the same
 * template again replaces the earlier copy. */
export function saveTemplateFromOutcome(template: OutcomeTemplate): SavedTemplate {
  const saved: SavedTemplate = {
    id: `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: template.name,
    kind: template.kind,
    targetId: template.targetId,
    firstTask: template.firstTaskWithoutSample ?? template.firstTask,
    does: template.does,
    outcome: template.outcome,
    inputs: (template.inputs ?? []).map((input) => ({ ...input })),
    sourceTemplateId: template.id,
    createdAt: Date.now(),
  };
  const kept = listSavedTemplates().filter((entry) => entry.sourceTemplateId !== template.id);
  localStorage.setItem(KEY, JSON.stringify([saved, ...kept]));
  notify();
  return saved;
}

export function deleteSavedTemplate(id: string): void {
  localStorage.setItem(KEY, JSON.stringify(listSavedTemplates().filter((entry) => entry.id !== id)));
  notify();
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
