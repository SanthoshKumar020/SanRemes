// local-first-routing: pinned local delegation with explicit manual
// escalation and no fallback. A delegation pinned to local stays local:
// when local cannot do it, the delegation waits for the person to
// escalate it explicitly. It never silently falls back to a cloud model
// — there is no code path here that picks a cloud target on failure.
// The only way a delegation leaves local is escalate(), called by a
// named person with a named target. The local engines are the ones
// Hermes already knows as local (server/drivers/acp/hermes.ts).
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const LOCAL_FIRST_ROUTING_FILE = "local-first-routing.json";

export const DEFAULT_LOCAL_ENGINES: readonly string[] = ["custom", "lmstudio", "ollama", "vllm", "llamacpp"];

export type LocalDelegationStatus = "pinned" | "waiting" | "escalated" | "done";

export interface LocalFailure {
  error: string;
  at: number;
}

export interface LocalDelegation {
  id: string;
  task: string;
  engine: string;
  status: LocalDelegationStatus;
  failures: LocalFailure[];
  escalatedTo: string | null;
  escalatedBy: string | null;
  at: number;
  updatedAt: number;
}

export interface LocalFirstRoutingOptions {
  localEngines?: readonly string[];
  dataDir?: string;
  now?: () => number;
}

interface LocalFirstStore {
  version: 1;
  delegations: LocalDelegation[];
}

function emptyStore(): LocalFirstStore {
  return { version: 1, delegations: [] };
}

function readStore(dataDir: string): LocalFirstStore {
  const path = join(dataDir, LOCAL_FIRST_ROUTING_FILE);
  if (!existsSync(path)) return emptyStore();
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { delegations?: unknown }).delegations)) return emptyStore();
    return parsed as LocalFirstStore;
  } catch {
    return emptyStore();
  }
}

function writeStore(dataDir: string, store: LocalFirstStore): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(join(dataDir, LOCAL_FIRST_ROUTING_FILE), `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
}

export function createLocalFirstRouting(options: LocalFirstRoutingOptions = {}): {
  localEngines(): readonly string[];
  pin(task: string, engine: string): { delegation: LocalDelegation } | { error: string };
  route(id: string): { to: "local"; engine: string } | { to: "done" } | { to: string; escalatedBy: string } | { error: string };
  localFailed(id: string, error: string): { delegation: LocalDelegation } | { error: string };
  escalate(id: string, by: string, target: string): { delegation: LocalDelegation } | { error: string };
  complete(id: string): { delegation: LocalDelegation } | { error: string };
  get(id: string): LocalDelegation | null;
  list(): LocalDelegation[];
} {
  const dataDir = options.dataDir ?? DATA_DIR;
  const now = options.now ?? Date.now;
  const engines = options.localEngines ?? DEFAULT_LOCAL_ENGINES;
  let counter = 0;

  function save(store: LocalFirstStore, delegation: LocalDelegation): LocalDelegation {
    writeStore(dataDir, { ...store, delegations: [delegation, ...store.delegations.filter((entry) => entry.id !== delegation.id)].slice(0, 200) });
    return delegation;
  }

  function find(store: LocalFirstStore, id: string): LocalDelegation | null {
    return store.delegations.find((entry) => entry.id === id) ?? null;
  }

  return {
    localEngines() {
      return engines;
    },

    pin(task, engine) {
      if (!task.trim()) return { error: "Send a task to pin." };
      if (!engines.includes(engine)) return { error: `${engine} is not a local engine I know. Local engines: ${engines.join(", ")}.` };
      counter += 1;
      const delegation: LocalDelegation = {
        id: `lfr-${now().toString(36)}-${counter}`,
        task: task.trim(),
        engine,
        status: "pinned",
        failures: [],
        escalatedTo: null,
        escalatedBy: null,
        at: now(),
        updatedAt: now(),
      };
      return { delegation: save(readStore(dataDir), delegation) };
    },

    route(id) {
      const delegation = find(readStore(dataDir), id);
      if (!delegation) return { error: `I do not know a delegation with id ${id}.` };
      if (delegation.status === "done") return { to: "done" };
      if (delegation.status === "escalated") return { to: delegation.escalatedTo ?? "", escalatedBy: delegation.escalatedBy ?? "" };
      return { to: "local", engine: delegation.engine };
    },

    localFailed(id, error) {
      const store = readStore(dataDir);
      const delegation = find(store, id);
      if (!delegation) return { error: `I do not know a delegation with id ${id}.` };
      if (delegation.status === "done" || delegation.status === "escalated") return { error: `Delegation ${id} is already ${delegation.status}.` };
      const updated: LocalDelegation = {
        ...delegation,
        status: "waiting",
        failures: [...delegation.failures, { error: error.slice(0, 500), at: now() }].slice(-20),
        updatedAt: now(),
      };
      return { delegation: save(store, updated) };
    },

    escalate(id, by, target) {
      if (!by.trim()) return { error: "Escalation needs the person doing it — it is a manual act, not an automatic one." };
      if (!target.trim()) return { error: "Escalation needs a named target." };
      const store = readStore(dataDir);
      const delegation = find(store, id);
      if (!delegation) return { error: `I do not know a delegation with id ${id}.` };
      if (delegation.status === "done") return { error: `Delegation ${id} is already done.` };
      if (delegation.status === "escalated") return { error: `Delegation ${id} is already escalated to ${delegation.escalatedTo}.` };
      const updated: LocalDelegation = { ...delegation, status: "escalated", escalatedTo: target.trim(), escalatedBy: by.trim(), updatedAt: now() };
      return { delegation: save(store, updated) };
    },

    complete(id) {
      const store = readStore(dataDir);
      const delegation = find(store, id);
      if (!delegation) return { error: `I do not know a delegation with id ${id}.` };
      if (delegation.status === "done") return { error: `Delegation ${id} is already done.` };
      if (delegation.status === "escalated") return { error: `Delegation ${id} is escalated; it is no longer local work.` };
      return { delegation: save(store, { ...delegation, status: "done", updatedAt: now() }) };
    },

    get(id) {
      return find(readStore(dataDir), id);
    },

    list() {
      return readStore(dataDir).delegations;
    },
  };
}
