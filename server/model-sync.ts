// protean-model-sync: fleet-wide provider + model presets. One preset
// (provider + model per role: main, auxiliary, sub-agent) applies
// consistently across bots; a preset change is one action, not one per
// bot. Presets reference only models and providers that already exist:
// the free-model chain (server/drivers/openrouter-free.ts) and the
// provider presets (server/model-catalog/presets.ts). No new model
// registry is built here. Applying needs the live bot store, which only
// server/index.ts holds; the applier is injected so wiring can land
// without growing index.ts, and without one a valid apply records as
// pending, like fleet-control.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import { FREE_MODEL_PREFERENCE } from "./drivers/openrouter-free.ts";
import { PROVIDER_PRESETS } from "./model-catalog/presets.ts";

export const MODEL_SYNC_FILE = "model-sync.json";

export type ModelSyncRole = "main" | "auxiliary" | "sub-agent";

export const MODEL_SYNC_ROLES: readonly ModelSyncRole[] = ["main", "auxiliary", "sub-agent"];

export interface RoleModel {
  provider: string;
  model: string;
}

export interface ModelPreset {
  id: string;
  name: string;
  roles: Record<ModelSyncRole, RoleModel>;
}

export type ModelApplicationStatus = "applied" | "pending" | "refused";

export interface ModelApplication {
  id: string;
  presetId: string;
  botId: string | null;
  botName: string;
  role: ModelSyncRole;
  provider: string;
  model: string;
  status: ModelApplicationStatus;
  reason: string | null;
  via: string;
  at: number;
}

export interface ModelSyncBot {
  id: string;
  name: string;
  model: string;
}

export interface ModelSyncOptions {
  listBots: () => ModelSyncBot[];
  catalog: string[];
  /** Applies the switch; returns false when the bot or model cannot be applied. */
  setModel: (botId: string, model: string) => boolean;
  dataDir?: string;
  now?: () => number;
}

const FREE_PROVIDER = "openrouter";

function builtinPresets(): ModelPreset[] {
  const [first, second, third, fourth] = FREE_MODEL_PREFERENCE;
  return [
    {
      id: "free",
      name: "Free",
      roles: {
        main: { provider: FREE_PROVIDER, model: first ?? "" },
        auxiliary: { provider: FREE_PROVIDER, model: second ?? first ?? "" },
        "sub-agent": { provider: FREE_PROVIDER, model: third ?? first ?? "" },
      },
    },
    {
      id: "free-light",
      name: "Free light",
      roles: {
        main: { provider: FREE_PROVIDER, model: fourth ?? first ?? "" },
        auxiliary: { provider: FREE_PROVIDER, model: second ?? first ?? "" },
        "sub-agent": { provider: FREE_PROVIDER, model: third ?? first ?? "" },
      },
    },
  ];
}

const KNOWN_PROVIDERS = new Set(PROVIDER_PRESETS.map((preset) => preset.id));

export function isKnownProvider(provider: string): boolean {
  return KNOWN_PROVIDERS.has(provider);
}

export function slugPresetName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "preset";
}

interface ModelSyncStore {
  version: 1;
  activePresetId: string;
  customPresets: ModelPreset[];
  assignments: Record<string, ModelSyncRole>;
  applications: ModelApplication[];
}

function emptyStore(): ModelSyncStore {
  return { version: 1, activePresetId: "free", customPresets: [], assignments: {}, applications: [] };
}

function readStore(dataDir: string): ModelSyncStore {
  const path = join(dataDir, MODEL_SYNC_FILE);
  if (!existsSync(path)) return emptyStore();
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object") return emptyStore();
    const store = parsed as Partial<ModelSyncStore>;
    return {
      version: 1,
      activePresetId: typeof store.activePresetId === "string" ? store.activePresetId : "free",
      customPresets: Array.isArray(store.customPresets) ? store.customPresets : [],
      assignments: store.assignments && typeof store.assignments === "object" ? store.assignments : {},
      applications: Array.isArray(store.applications) ? store.applications : [],
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(dataDir: string, store: ModelSyncStore): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(join(dataDir, MODEL_SYNC_FILE), `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
}

export function createModelSync(options: ModelSyncOptions): {
  presets(): ModelPreset[];
  activePreset(): ModelPreset | undefined;
  setActive(presetId: string): ModelPreset | null;
  createPreset(name: string, roles: Record<ModelSyncRole, RoleModel>): { preset: ModelPreset } | { error: string };
  assign(botId: string, role: ModelSyncRole): { role: ModelSyncRole } | { error: string };
  assignments(): Record<string, ModelSyncRole>;
  applyPreset(presetId: string, via: string): { preset: ModelPreset; applications: ModelApplication[] } | { error: string };
  applyApplication(id: string): ModelApplication | null;
  status(): { presets: ModelPreset[]; activePresetId: string; assignments: Record<string, ModelSyncRole>; bots: ModelSyncBot[]; applications: ModelApplication[] };
} {
  const dataDir = options.dataDir ?? DATA_DIR;
  const now = options.now ?? Date.now;
  let counter = 0;

  function allPresets(store: ModelSyncStore): ModelPreset[] {
    return [...builtinPresets(), ...store.customPresets];
  }

  function validateRoles(roles: Record<ModelSyncRole, RoleModel>): string | null {
    for (const role of MODEL_SYNC_ROLES) {
      const entry = roles[role];
      if (!entry || typeof entry.provider !== "string" || typeof entry.model !== "string") return `Preset role ${role} needs a provider and a model.`;
      if (!isKnownProvider(entry.provider)) return `Unknown provider ${entry.provider} for role ${role}.`;
      if (!options.catalog.includes(entry.model)) return `Unknown model ${entry.model} for role ${role}.`;
    }
    return null;
  }

  return {
    presets() {
      return allPresets(readStore(dataDir));
    },

    activePreset() {
      const store = readStore(dataDir);
      return allPresets(store).find((preset) => preset.id === store.activePresetId);
    },

    setActive(presetId) {
      const store = readStore(dataDir);
      const preset = allPresets(store).find((entry) => entry.id === presetId);
      if (!preset) return null;
      writeStore(dataDir, { ...store, activePresetId: presetId });
      return preset;
    },

    createPreset(name, roles) {
      const problem = validateRoles(roles);
      if (problem) return { error: problem };
      const store = readStore(dataDir);
      const id = slugPresetName(name);
      if (allPresets(store).some((preset) => preset.id === id)) return { error: `A preset called ${name} already exists.` };
      const preset: ModelPreset = { id, name: name.trim(), roles };
      writeStore(dataDir, { ...store, customPresets: [...store.customPresets, preset] });
      return { preset };
    },

    assign(botId, role) {
      if (!MODEL_SYNC_ROLES.includes(role)) return { error: `Unknown role ${role}.` };
      const bots = options.listBots();
      if (!bots.some((bot) => bot.id === botId)) return { error: `I do not know a bot with id ${botId}.` };
      const store = readStore(dataDir);
      writeStore(dataDir, { ...store, assignments: { ...store.assignments, [botId]: role } });
      return { role };
    },

    assignments() {
      return readStore(dataDir).assignments;
    },

    applyPreset(presetId, via) {
      const store = readStore(dataDir);
      const preset = allPresets(store).find((entry) => entry.id === presetId);
      if (!preset) return { error: `I do not know a preset called ${presetId}.` };
      const bots = options.listBots();
      const applications: ModelApplication[] = [];
      for (const bot of bots) {
        const role = store.assignments[bot.id] ?? "main";
        const target = preset.roles[role];
        counter += 1;
        const base = { id: `ms-${now().toString(36)}-${counter}`, presetId, botId: bot.id, botName: bot.name, role, provider: target.provider, model: target.model, via, at: now() };
        if (!options.catalog.includes(target.model)) {
          applications.push({ ...base, status: "refused", reason: "unknown model" });
          continue;
        }
        const applied = options.setModel(bot.id, target.model);
        applications.push(applied ? { ...base, status: "applied", reason: null } : { ...base, status: "pending", reason: "no bot store wired" });
      }
      writeStore(dataDir, { ...store, activePresetId: presetId, applications: [...applications, ...store.applications].slice(0, 200) });
      return { preset, applications };
    },

    applyApplication(id) {
      const store = readStore(dataDir);
      const application = store.applications.find((entry) => entry.id === id);
      if (!application || application.status !== "pending" || !application.botId) return null;
      if (!options.setModel(application.botId, application.model)) return application;
      const applied: ModelApplication = { ...application, status: "applied", reason: null };
      writeStore(dataDir, { ...store, applications: store.applications.map((entry) => (entry.id === id ? applied : entry)) });
      return applied;
    },

    status() {
      const store = readStore(dataDir);
      return { presets: allPresets(store), activePresetId: store.activePresetId, assignments: store.assignments, bots: options.listBots(), applications: store.applications };
    },
  };
}
