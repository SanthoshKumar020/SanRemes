import { windowPrefChanged } from "./window-pref-changes";

export type LandingPage = "home" | "chats" | "team";
export const LANDING_PAGE_KEY = "sanremes-landing-page";
export const DEFAULT_LANDING_PAGE: LandingPage = "home";

function isLandingPage(value: unknown): value is LandingPage {
  return value === "home" || value === "chats" || value === "team";
}

function getStore(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readLandingPage(): LandingPage {
  try {
    const stored = getStore()?.getItem(LANDING_PAGE_KEY);
    return isLandingPage(stored) ? stored : DEFAULT_LANDING_PAGE;
  } catch {
    return DEFAULT_LANDING_PAGE;
  }
}

export function setLandingPage(page: LandingPage): void {
  try {
    getStore()?.setItem(LANDING_PAGE_KEY, page);
  } catch {
  }
  windowPrefChanged();
}
