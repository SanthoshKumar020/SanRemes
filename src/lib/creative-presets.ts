import type { LocaleKey } from "@/locales";
import { ARTIFACT_TEMPLATES, type CreateKind, type TemplateEntry } from "./clarity-create";

export type CreativePresetId = "social" | "pitch" | "short-video" | "report";

export interface CreativePreset {
  id: CreativePresetId;
  nameKey: LocaleKey;
  descriptionKey: LocaleKey;
  kind: CreateKind;
  templateId?: string;
  /** The title the format takes: only the document presets set one. */
  title?: string;
  prompt: string;
}

/** One-tap starting points for the creative tools: each prefills the kind, template, title and
 * description the format needs, so the person edits the idea instead of the setup. */
export const CREATIVE_PRESETS: ReadonlyArray<CreativePreset> = [
  {
    id: "social",
    nameKey: "clarity.presets.social",
    descriptionKey: "clarity.presets.socialDesc",
    kind: "image",
    prompt: "A bold square image for a social post, with one clear subject and space for a short caption.",
  },
  {
    id: "pitch",
    nameKey: "clarity.presets.pitch",
    descriptionKey: "clarity.presets.pitchDesc",
    kind: "document",
    templateId: "slides",
    title: "Pitch",
    prompt: "A short pitch deck: the problem, the idea, why now, and what happens next.",
  },
  {
    id: "short-video",
    nameKey: "clarity.presets.shortVideo",
    descriptionKey: "clarity.presets.shortVideoDesc",
    kind: "video",
    prompt: "A vertical short video under a minute: one scene per sentence, with a clear opening line.",
  },
  {
    id: "report",
    nameKey: "clarity.presets.report",
    descriptionKey: "clarity.presets.reportDesc",
    kind: "document",
    templateId: "doc",
    title: "Report",
    prompt: "A one-page report: what happened, what it means, and what happens next.",
  },
];

export interface PresetApplication {
  kind: CreateKind;
  template: TemplateEntry | null;
  title: string;
  prompt: string;
}

/** The create form's state for a preset: its template resolved to the entry the form already knows. */
export function applyCreativePreset(preset: CreativePreset): PresetApplication {
  return {
    kind: preset.kind,
    template: preset.templateId
      ? ARTIFACT_TEMPLATES.find((entry) => entry.id === preset.templateId) ?? null
      : null,
    title: preset.title ?? "",
    prompt: preset.prompt,
  };
}
