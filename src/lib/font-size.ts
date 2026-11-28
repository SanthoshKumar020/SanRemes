import { windowPrefChanged } from "./window-pref-changes";

export type FontSize = "standard" | "large";
export const FONT_SIZE_KEY = "sanremes-font-size";
export const DEFAULT_FONT_SIZE: FontSize = "standard";

function isFontSize(value: unknown): value is FontSize {
  return value === "standard" || value === "large";
}

function getStore(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readFontSize(): FontSize {
  try {
    const stored = getStore()?.getItem(FONT_SIZE_KEY);
    return isFontSize(stored) ? stored : DEFAULT_FONT_SIZE;
  } catch {
    return DEFAULT_FONT_SIZE;
  }
}

export function applyFontSize(id: FontSize): void {
  if (id === DEFAULT_FONT_SIZE) delete document.documentElement.dataset.fontSize;
  else document.documentElement.dataset.fontSize = id;
  try {
    getStore()?.setItem(FONT_SIZE_KEY, id);
  } catch {
  }
  windowPrefChanged();
}
