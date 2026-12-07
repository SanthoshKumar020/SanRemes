import { useEffect, useSyncExternalStore } from "react";

import type { RegistryEntry, RegistryProblem } from "../../shared/registry.ts";
import { api } from "@/state/store";

export type { RegistryEntry, RegistryProblem } from "../../shared/registry.ts";

export interface RegistryData {
  entries: RegistryEntry[];
  problems: RegistryProblem[];
}

const EMPTY: RegistryData = { entries: [], problems: [] };

let cached: { data: RegistryData | null; error: boolean } = { data: null, error: false };
let inflight: Promise<RegistryData> | null = null;
let generation = 0;
const listeners = new Set<() => void>();
const snapshot = () => cached;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function loadRegistry(force = false): Promise<RegistryData> {
  if (!force && cached.data && !cached.error) return Promise.resolve(cached.data);
  if (!force && inflight) return inflight;
  const requestGeneration = ++generation;
  inflight = api<RegistryData>("/api/registry")
    .then((result) => {
      if (requestGeneration === generation) {
        cached = { data: { entries: result.entries ?? [], problems: result.problems ?? [] }, error: false };
        for (const listener of listeners) listener();
      }
      return cached.data ?? EMPTY;
    })
    .catch(() => {
      if (requestGeneration === generation) {
        cached = { ...cached, error: true };
        for (const listener of listeners) listener();
      }
      return cached.data ?? EMPTY;
    })
    .finally(() => {
      if (requestGeneration === generation) inflight = null;
    });
  return inflight;
}

/** The registry, read-only: what is installed, at which version, and what
 * does not line up. Nothing here can change an entry. */
export function useRegistry(): { entries: RegistryEntry[]; problems: RegistryProblem[]; loading: boolean; error: boolean; refresh: () => void } {
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void loadRegistry(true);
  }, []);
  return {
    entries: state.data?.entries ?? [],
    problems: state.data?.problems ?? [],
    loading: !state.data && !state.error,
    error: state.error,
    refresh: () => void loadRegistry(true),
  };
}
