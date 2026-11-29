import { createContext, useContext } from "react";
import type { LocaleKey } from "@/locales";
import { pageById, type SettingsIndexEntry, type SettingsPageId } from "./settings-index";

export type SettingScopeKind = "global" | "place" | "all-bots" | "bot";

/** What a setting changes: the whole app, this place, every bot here, or one bot. */
export interface SettingScope {
  kind: SettingScopeKind;
  /** the one bot, for a per-bot row */
  botName?: string;
}

/** A group's scope, for rows whose scope differs from their page's (people, per-bot links). */
export const RowScopeContext = createContext<SettingScope | null>(null);

/** The open page's scope, as the Settings window provides it. */
export const PageScopeContext = createContext<{ scope: SettingScope; placeName: string } | null>(null);

/** A page's own scope: Team Defaults sets defaults for every bot; a place page changes that place; the rest are global. */
export function pageScope(page: SettingsPageId): SettingScope {
  if (page === "team-defaults") return { kind: "all-bots" };
  return pageById(page).owner === "place" ? { kind: "place" } : { kind: "global" };
}

/** A search hit's scope, from its page: the bot jump is per-bot, Team Defaults is all bots. */
export function hitScope(entry: SettingsIndexEntry): SettingScope {
  if (entry.jump === "bot") return { kind: "bot" };
  return pageScope(entry.page);
}

export function scopeLabelKey(scope: SettingScope): LocaleKey {
  switch (scope.kind) {
    case "global": return "settings.scope.rowGlobal";
    case "place": return "settings.scope.rowPlace";
    case "all-bots": return "settings.scope.rowAllBots";
    case "bot": return scope.botName ? "settings.scope.rowBotNamed" : "settings.scope.rowBot";
  }
}

export function scopeLabelParams(scope: SettingScope, placeName: string): Record<string, string> | undefined {
  if (scope.kind === "place") return { place: placeName };
  if (scope.kind === "bot" && scope.botName) return { bot: scope.botName };
  return undefined;
}

/** The scope a row shows: its own, then its group's, then its page's. Outside Settings there is none. */
export function useRowScope(explicit?: SettingScope): { scope: SettingScope; placeName: string } | null {
  const group = useContext(RowScopeContext);
  const page = useContext(PageScopeContext);
  if (explicit) return { scope: explicit, placeName: page?.placeName ?? "" };
  if (group) return { scope: group, placeName: page?.placeName ?? "" };
  return page;
}
