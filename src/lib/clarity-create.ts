import { leadComposerDraft } from "./drafts";
import type { AppState } from "@/state/store";
import type { LocaleKey } from "@/locales";

export type CreateKind = "image" | "video" | "document" | "spreadsheet" | "whiteboard";

export type CraftKind = "art" | "film" | "photo" | "effects";

/** The template ids in server/artifacts/templates.ts: the only document, deck and design templates in the repo. */
export type ArtifactTemplateId = "doc" | "slides" | "design";

export type DesignLayout = "hero" | "pricing" | "portfolio" | "dashboard" | "signup";

export interface TemplateEntry {
  id: string;
  template: ArtifactTemplateId;
  layout?: DesignLayout;
  kind: CreateKind;
  nameKey: LocaleKey;
  descriptionKey: LocaleKey;
}

export const ARTIFACT_TEMPLATES: ReadonlyArray<TemplateEntry> = [
  { id: "doc", template: "doc", kind: "document", nameKey: "clarity.templates.doc", descriptionKey: "clarity.templates.docDesc" },
  { id: "slides", template: "slides", kind: "document", nameKey: "clarity.templates.slides", descriptionKey: "clarity.templates.slidesDesc" },
  { id: "design-hero", template: "design", layout: "hero", kind: "document", nameKey: "clarity.templates.designHero", descriptionKey: "clarity.templates.designHeroDesc" },
  { id: "design-pricing", template: "design", layout: "pricing", kind: "document", nameKey: "clarity.templates.designPricing", descriptionKey: "clarity.templates.designPricingDesc" },
  { id: "design-portfolio", template: "design", layout: "portfolio", kind: "document", nameKey: "clarity.templates.designPortfolio", descriptionKey: "clarity.templates.designPortfolioDesc" },
  { id: "design-dashboard", template: "design", layout: "dashboard", kind: "document", nameKey: "clarity.templates.designDashboard", descriptionKey: "clarity.templates.designDashboardDesc" },
  { id: "design-signup", template: "design", layout: "signup", kind: "document", nameKey: "clarity.templates.designSignup", descriptionKey: "clarity.templates.designSignupDesc" },
];

export const CREATE_KINDS: ReadonlyArray<CreateKind> = ["image", "video", "document", "spreadsheet", "whiteboard"];

export const CRAFT_KINDS: ReadonlyArray<CraftKind> = ["art", "film", "photo", "effects"];

/** A create kind takes a title as well as a description. Images and video are described, not titled. */
export function createKindTakesTitle(kind: CreateKind): boolean {
  return kind === "document" || kind === "spreadsheet" || kind === "whiteboard";
}

export interface CreateInput {
  kind: CreateKind;
  title: string;
  prompt: string;
  template?: TemplateEntry;
}

/** The message that starts the bot's existing flow for the kind: generate_image and edit_image,
 * Motion for video, build_artifact for documents, decks and designs, show_spreadsheet and the
 * whiteboard tool for the other two. */
export function starterPrompt(input: CreateInput): string {
  const title = input.title.trim();
  const prompt = input.prompt.trim();
  const about = prompt ? ` ${prompt}` : "";
  if (input.template) {
    if (input.template.template === "slides") return `Make a presentation titled "${title || "Untitled"}".${about}`;
    if (input.template.template === "design") return `Design a ${input.template.layout ?? "hero"} page titled "${title || "Untitled"}".${about}`;
    return `Write a document titled "${title || "Untitled"}".${about}`;
  }
  switch (input.kind) {
    case "image":
      return `Generate an image: ${prompt}`;
    case "video":
      return `Make a video: ${prompt}`;
    case "document":
      return `Write a document titled "${title || "Untitled"}".${about}`;
    case "spreadsheet":
      return `Make a spreadsheet titled "${title || "Untitled"}".${about}`;
    case "whiteboard":
      return `Start a whiteboard titled "${title || "Untitled"}".${about}`;
  }
}

/** The message that starts one craft capability's existing flow: the consistency prompt builders
 * feeding local image generation, the timeline compiler feeding Motion, edit_image for photo
 * edits, and the keyframe tracks feeding Motion's ffmpeg expressions. */
export function craftStarterPrompt(kind: CraftKind, prompt: string): string {
  const detail = prompt.trim();
  switch (kind) {
    case "art":
      return `Make a set of images with the same character, wardrobe and setting throughout.${detail ? ` ${detail}` : ""}`;
    case "film":
      return `Build a video timeline from these clips:${detail ? ` ${detail}` : ""}`;
    case "photo":
      return `Edit the image in this chat:${detail ? ` ${detail}` : ""}`;
    case "effects":
      return `Animate this with keyframes that ease between set points:${detail ? ` ${detail}` : ""}`;
  }
}

type ComposerState = Pick<AppState, "activeView" | "selectedId" | "groups" | "bots">;

/** The composer on screen: the open room's or bot's conversation, as in the sidebar people list. */
export function currentComposerDraftId(state: ComposerState): string | null {
  if (state.activeView !== "chat") return null;
  const group = state.groups.find((one) => one.id === state.selectedId);
  if (group) return `group:${group.id}:${group.threadId}`;
  const bot = state.bots.find((one) => one.id === state.selectedId);
  return bot ? `bot:${bot.id}:${bot.threadId}` : null;
}

/** Leads the open composer's draft with the text and puts the cursor in it, so the person
 * reads it and sends it when ready. Nothing is sent on their behalf. */
export function startInChat(draftId: string, text: string): void {
  leadComposerDraft(draftId, text);
  requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('[data-tour="composer"] textarea')?.focus());
}
