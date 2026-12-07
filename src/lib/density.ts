import { windowPrefChanged } from "./window-pref-changes";

export type Density = "comfortable" | "compact";
export const DENSITY_KEY = "sanremes-density";
export const DEFAULT_DENSITY: Density = "comfortable";

function isDensity(value: unknown): value is Density {
  return value === "comfortable" || value === "compact";
}

function getStore(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readDensity(): Density {
  try {
    const stored = getStore()?.getItem(DENSITY_KEY);
    return isDensity(stored) ? stored : DEFAULT_DENSITY;
  } catch {
    return DEFAULT_DENSITY;
  }
}

export function applyDensity(id: Density): void {
  if (id === DEFAULT_DENSITY) delete document.documentElement.dataset.density;
  else document.documentElement.dataset.density = id;
  try {
    getStore()?.setItem(DENSITY_KEY, id);
  } catch {
  }
  windowPrefChanged();
}
