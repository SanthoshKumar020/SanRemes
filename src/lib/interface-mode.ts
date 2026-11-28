import { useSyncExternalStore } from "react";

import { hasPriorRun } from "./prior-run";
import { SIMPLE_ONLY } from "./simple-only";
import { windowPrefChanged } from "./window-pref-changes";

export const ADVANCED_MODE_KEY = "sanremes-advanced-mode";

let sessionChoice: boolean | undefined;
const listeners = new Set<() => void>();

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function readAdvancedMode(): boolean {
  if (SIMPLE_ONLY) return false;
  if (sessionChoice !== undefined) return sessionChoice;
  try {
    const store = storage();
    const stored = store?.getItem(ADVANCED_MODE_KEY);
    if (stored === "1") return true;
    if (stored === "0") return false;
    return hasPriorRun(store);
  } catch {
    return false;
  }
}

export function settleAdvancedModeDefault(): void {
  try {
    if (storage()?.getItem(ADVANCED_MODE_KEY) == null) setAdvancedMode(readAdvancedMode());
  } catch {
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key !== ADVANCED_MODE_KEY && event.key !== null) return;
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

export function setAdvancedMode(enabled: boolean): void {
  if (SIMPLE_ONLY) return;
  sessionChoice = enabled;
  try {
    storage()?.setItem(ADVANCED_MODE_KEY, enabled ? "1" : "0");
  } catch {
  }
  notify();
  windowPrefChanged();
}

export function useAdvancedMode(): boolean {
  return useSyncExternalStore(subscribe, readAdvancedMode, () => false);
}

/** Power mode's switch lives in Settings → Features from the Default/Power migration; the storage is ready now so that
 * migration can map it. Same mechanism as the mode key above: local, per device, never on the server. */
export const POWER_MODE_KEY = "sanremes-power-mode";

let powerSessionChoice: boolean | undefined;
const powerListeners = new Set<() => void>();

function notifyPower() {
  for (const listener of powerListeners) listener();
}

function onPowerStorage(event: StorageEvent) {
  if (event.key !== POWER_MODE_KEY && event.key !== null) return;
  if (event.storageArea && event.storageArea !== storage()) return;
  powerSessionChoice = undefined;
  notifyPower();
}

function subscribePower(listener: () => void): () => void {
  powerListeners.add(listener);
  if (powerListeners.size === 1 && typeof window !== "undefined") {
    window.addEventListener("storage", onPowerStorage);
  }
  return () => {
    powerListeners.delete(listener);
    if (powerListeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onPowerStorage);
    }
  };
}

export function readPowerMode(): boolean {
  if (powerSessionChoice !== undefined) return powerSessionChoice;
  try {
    return storage()?.getItem(POWER_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPowerMode(enabled: boolean): void {
  powerSessionChoice = enabled;
  try {
    storage()?.setItem(POWER_MODE_KEY, enabled ? "1" : "0");
  } catch {
  }
  notifyPower();
  windowPrefChanged();
}

export function usePowerMode(): boolean {
  return useSyncExternalStore(subscribePower, readPowerMode, () => false);
}
