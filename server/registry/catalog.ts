// The catalog: Systems plus Skills as one read-only list. Systems come from
// the Systems store, Skills from the bundled and user skill folders. The
// catalog never writes anything: it is rebuilt from its sources on every
// read, so it cannot drift from what is actually installed.
import { systemVersionString, validateCatalog, type RegistryEntry, type RegistryProblem } from "../../shared/registry.ts";
import type { BundledSkill } from "../skill-library.ts";
import type { SystemRecord } from "../../shared/systems.ts";

export type { RegistryEntry, RegistryProblem } from "../../shared/registry.ts";

export interface CatalogInput {
  systems: readonly SystemRecord[];
  bundledSkills: readonly BundledSkill[];
  userSkills: readonly BundledSkill[];
}

export function buildCatalog(input: CatalogInput): RegistryEntry[] {
  const entries: RegistryEntry[] = [];
  for (const system of input.systems) {
    entries.push({
      kind: "system",
      id: system.id,
      name: system.name,
      version: systemVersionString(system.version),
      description: system.description,
      source: system.builtin === true ? "builtin" : "user",
      dependsOn: [],
    });
  }
  for (const skill of input.bundledSkills) {
    entries.push({
      kind: "skill",
      id: skill.manifest.id,
      name: skill.manifest.name,
      version: skill.manifest.version,
      description: skill.manifest.description,
      source: "bundled",
      dependsOn: skill.manifest.dependsOn ?? [],
    });
  }
  for (const skill of input.userSkills) {
    entries.push({
      kind: "skill",
      id: skill.manifest.id,
      name: skill.manifest.name,
      version: skill.manifest.version,
      description: skill.manifest.description,
      source: "user",
      dependsOn: skill.manifest.dependsOn ?? [],
    });
  }
  entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "system" ? -1 : 1));
  return entries;
}

/** The catalog with its health: an empty problems list means every entry's
 * dependencies resolve to an installed entry at a satisfying version. */
export function catalogHealth(entries: readonly RegistryEntry[]): RegistryProblem[] {
  return validateCatalog(entries);
}

export function findEntry(entries: readonly RegistryEntry[], kind: RegistryEntry["kind"], id: string): RegistryEntry | undefined {
  return entries.find((entry) => entry.kind === kind && entry.id === id);
}
