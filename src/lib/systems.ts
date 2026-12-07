import { useEffect, useSyncExternalStore } from "react";

import { parseToolScope } from "../../shared/tool-scope.ts";
import type { SystemInput, SystemRecord } from "../../shared/systems.ts";
import { api } from "@/state/store";

export type { SystemInput, SystemRecord } from "../../shared/systems.ts";

export interface SystemsData {
  systems: SystemRecord[];
  botDefaults: Record<string, string>;
  threadAttachments: Record<string, string>;
}

const EMPTY: SystemsData = { systems: [], botDefaults: {}, threadAttachments: {} };

let cached: { data: SystemsData | null; error: boolean } = { data: null, error: false };
let inflight: Promise<SystemsData> | null = null;
let generation = 0;
const listeners = new Set<() => void>();
const snapshot = () => cached;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function update(data: SystemsData): void {
  generation += 1;
  inflight = null;
  cached = { data, error: false };
  for (const listener of listeners) listener();
}

export function loadSystems(force = false): Promise<SystemsData> {
  if (!force && cached.data && !cached.error) return Promise.resolve(cached.data);
  if (!force && inflight) return inflight;
  const requestGeneration = ++generation;
  inflight = api<SystemsData>("/api/systems")
    .then((result) => {
      if (requestGeneration === generation) {
        update({
          systems: result.systems ?? [],
          botDefaults: result.botDefaults ?? {},
          threadAttachments: result.threadAttachments ?? {},
        });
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

export function useSystems(): SystemsData & { loading: boolean; error: boolean; refresh: () => Promise<SystemsData> } {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void loadSystems(true);
  }, []);
  return { ...(current.data ?? EMPTY), loading: current.data === null && !current.error, error: current.error, refresh: () => loadSystems(true) };
}

async function refreshAfter<T>(work: Promise<T>): Promise<T> {
  const result = await work;
  await loadSystems(true);
  return result;
}

export function createSystem(input: SystemInput): Promise<SystemRecord> {
  return refreshAfter(api<SystemRecord>("/api/systems", { method: "POST", body: JSON.stringify(input) }));
}

export function updateSystem(id: string, input: SystemInput): Promise<SystemRecord> {
  return refreshAfter(api<SystemRecord>(`/api/systems/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) }));
}

export function deleteSystem(id: string): Promise<void> {
  return refreshAfter(api(`/api/systems/${encodeURIComponent(id)}`, { method: "DELETE" }));
}

export function duplicateSystem(id: string): Promise<SystemRecord> {
  return refreshAfter(api<SystemRecord>(`/api/systems/${encodeURIComponent(id)}/duplicate`, { method: "POST" }));
}

export function setBotDefault(botId: string, systemId: string | null): Promise<void> {
  return refreshAfter(api("/api/systems/defaults", { method: "POST", body: JSON.stringify({ botId, systemId }) }));
}

export function attachThread(threadId: string, systemId: string | null): Promise<void> {
  return refreshAfter(api("/api/systems/attach", { method: "POST", body: JSON.stringify({ threadId, systemId }) }));
}

/** The System a chat runs inside: its own attachment first, then its bot's default. */
export function systemFor(botId: string, threadId: string, data: SystemsData): SystemRecord | undefined {
  const attachedId = data.threadAttachments[threadId] ?? data.botDefaults[botId];
  if (!attachedId) return undefined;
  return data.systems.find((system) => system.id === attachedId);
}

export function systemUsage(id: string, data: SystemsData): { botIds: string[]; threadIds: string[] } {
  return {
    botIds: Object.entries(data.botDefaults).filter(([, systemId]) => systemId === id).map(([botId]) => botId),
    threadIds: Object.entries(data.threadAttachments).filter(([, systemId]) => systemId === id).map(([threadId]) => threadId),
  };
}

/** A tool selector is valid when the server's scope parser accepts it. */
export function isValidToolSelector(selector: string): boolean {
  return parseToolScope({ allow: [selector] }).ok;
}
