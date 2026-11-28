import { describe, expect, it } from "vitest";

import type { SystemRecord } from "../../shared/systems.ts";
import type { BundledSkill } from "../skill-library.ts";
import { buildCatalog, catalogHealth, findEntry } from "./catalog.ts";

function system(over: Partial<SystemRecord> = {}): SystemRecord {
  return {
    id: "system-job",
    name: "Job Application",
    description: "Apply truthfully.",
    objective: "Apply.",
    instructions: "Never invent.",
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
    version: 2,
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

function skill(id: string, version: string, dependsOn?: Array<{ id: string; version: string }>): BundledSkill {
  return {
    manifest: {
      id,
      name: id,
      version,
      description: `${id} skill.`,
      defaultEnabled: true,
      triggerTerms: [id],
      requiredCapabilities: [],
      ...(dependsOn ? { dependsOn: dependsOn.map((dep) => ({ kind: "skill" as const, id: dep.id, version: dep.version })) } : {}),
    },
    instructions: "---\nDo it.",
    directory: `/skills/${id}`,
  };
}

describe("buildCatalog", () => {
  it("maps Systems to semver versions and marks builtins", () => {
    const entries = buildCatalog({
      systems: [system({ builtin: true }), system({ id: "system-mine", name: "Mine", builtin: false, version: 1 })],
      bundledSkills: [],
      userSkills: [],
    });
    expect(entries).toEqual([
      expect.objectContaining({ kind: "system", id: "system-job", version: "2.0.0", source: "builtin", dependsOn: [] }),
      expect.objectContaining({ kind: "system", id: "system-mine", version: "1.0.0", source: "user" }),
    ]);
  });

  it("lists bundled and user skills with their declared dependencies", () => {
    const entries = buildCatalog({
      systems: [],
      bundledSkills: [skill("ffmpeg", "1.0.0")],
      userSkills: [skill("shorts", "0.3.0", [{ id: "ffmpeg", version: "^1.0.0" }])],
    });
    expect(entries).toEqual([
      expect.objectContaining({ kind: "skill", id: "ffmpeg", source: "bundled", dependsOn: [] }),
      expect.objectContaining({ kind: "skill", id: "shorts", source: "user", dependsOn: [{ kind: "skill", id: "ffmpeg", version: "^1.0.0" }] }),
    ]);
  });

  it("sorts Systems before Skills, each by name", () => {
    const entries = buildCatalog({
      systems: [system({ id: "b", name: "Beta" }), system({ id: "a", name: "Alpha" })],
      bundledSkills: [skill("zebra", "1.0.0")],
      userSkills: [],
    });
    expect(entries.map((entry) => entry.id)).toEqual(["a", "b", "zebra"]);
  });
});

describe("catalogHealth", () => {
  it("flags a user skill whose dependency is missing", () => {
    const entries = buildCatalog({
      systems: [],
      bundledSkills: [],
      userSkills: [skill("shorts", "0.3.0", [{ id: "ffmpeg", version: "^1.0.0" }])],
    });
    expect(catalogHealth(entries).map((problem) => problem.issue)).toEqual(["missing-dependency"]);
  });

  it("passes when the dependency is installed at a satisfying version", () => {
    const entries = buildCatalog({
      systems: [],
      bundledSkills: [skill("ffmpeg", "1.4.0")],
      userSkills: [skill("shorts", "0.3.0", [{ id: "ffmpeg", version: "^1.0.0" }])],
    });
    expect(catalogHealth(entries)).toEqual([]);
  });
});

describe("findEntry", () => {
  it("finds by kind and id, and nothing else", () => {
    const entries = buildCatalog({ systems: [system()], bundledSkills: [skill("ffmpeg", "1.0.0")], userSkills: [] });
    expect(findEntry(entries, "system", "system-job")?.name).toBe("Job Application");
    expect(findEntry(entries, "skill", "system-job")).toBeUndefined();
    expect(findEntry(entries, "skill", "missing")).toBeUndefined();
  });
});
