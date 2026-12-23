import type { SettingsPageId } from "@/state/store";

/** First run is Company + Chat: power surfaces stay behind More until the
 * person has sent a first message or turned Power mode on. */
export function isFirstRunHome(power: boolean, hasUserMessage: boolean): boolean {
  return !power && !hasUserMessage;
}

/** Freefall is a power surface: no floating entry for a new user, but a
 * session that is already open or active always keeps its Stop within reach. */
export function freefallEntryVisible(power: boolean, openOrActive: boolean): boolean {
  return power || openOrActive;
}

export type SettingsGroup = "basics" | "company" | "advanced";

export const SETTINGS_GROUP_ORDER: readonly SettingsGroup[] = ["basics", "company", "advanced"];

const PAGE_GROUP: Record<SettingsPageId, SettingsGroup> = {
  general: "basics",
  appearance: "basics",
  "voice-sound": "basics",
  shortcuts: "basics",
  about: "basics",
  "ai-models": "company",
  "team-defaults": "company",
  "connected-apps": "company",
  computers: "advanced",
  "privacy-data": "advanced",
  features: "advanced",
  advanced: "advanced",
};

export function settingsGroupForPage(page: SettingsPageId): SettingsGroup {
  return PAGE_GROUP[page];
}

/** Pages in Basics / Company / Advanced order, keeping each group's own
 * order as the index lists it. Grouping only: nothing is hidden. */
export function groupSettingsPages<T extends { id: SettingsPageId }>(pages: readonly T[]): Array<{ group: SettingsGroup; pages: T[] }> {
  return SETTINGS_GROUP_ORDER
    .map((group) => ({ group, pages: pages.filter((page) => PAGE_GROUP[page.id] === group) }))
    .filter((entry) => entry.pages.length > 0);
}
