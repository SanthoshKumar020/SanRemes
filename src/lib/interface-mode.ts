import { useSyncExternalStore } from "react";

import { hasPriorRun } from "./prior-run";
import { windowPrefChanged } from "./window-pref-changes";

/** Power mode's switch lives in Settings → Features. Same storage as the mode key it replaces: local, per device,
 * never on the server. */
export const POWER_MODE_KEY = "sanremes-power-mode";

/** Keys the retired mode left in browsers that ran it; read once at boot to map that browser's mode onto Power, then
 * removed. The device settings the retired mode could change are never reset by this migration. */
export const LEGACY_ADVANCED_MODE_KEY = "sanremes-advanced-mode";
export const LEGACY_NEW_LOOK_KEY = "sanremes-new-look";
export const LEGACY_ADVANCED_BACK_KEY = "sanremes-advanced-back";

let sessionChoice: boolean | undefined;
const listeners = new Set<() => void>();

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function legacyPower(store: Storage | undefined): boolean {
  if (!store) return false;
  const stored = store.getItem(LEGACY_ADVANCED_MODE_KEY);
  if (stored === "1") return true;
  if (stored === "0") return false;
  const look = store.getItem(LEGACY_NEW_LOOK_KEY);
  if (look === "due" || look === "seen") return true;
  if (look === "none") return false;
  return hasPriorRun(store);
}

export function readPowerMode(): boolean {
  if (sessionChoice !== undefined) return sessionChoice;
  try {
    const store = storage();
    const stored = store?.getItem(POWER_MODE_KEY);
    if (stored === "1") return true;
    if (stored === "0") return false;
    return legacyPower(store);
  } catch {
    return false;
  }
}

export function settlePowerMode(): void {
  try {
    const store = storage();
    if (!store) return;
    if (store.getItem(POWER_MODE_KEY) == null) setPowerMode(readPowerMode());
    store.removeItem(LEGACY_ADVANCED_MODE_KEY);
    store.removeItem(LEGACY_NEW_LOOK_KEY);
    store.removeItem(LEGACY_ADVANCED_BACK_KEY);
  } catch {
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key !== POWER_MODE_KEY && event.key !== null) return;
  if (event.storageArea && event.storageArea !== storage()) return;
  sessionChoice = undefined;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function setPowerMode(enabled: boolean): void {
  sessionChoice = enabled;
  try {
    storage()?.setItem(POWER_MODE_KEY, enabled ? "1" : "0");
  } catch {
  }
  notify();
  windowPrefChanged();
}

export function usePowerMode(): boolean {
  return useSyncExternalStore(subscribe, readPowerMode, () => false);
}
