import { describe, expect, it } from "vitest";

import type { SystemRecord } from "../../shared/systems";
import {
  exportSystemJson,
  parseSystemImport,
  parseTrySystemHash,
  systemExportFileName,
  systemExportText,
  systemShareFilename,
  trySystemLink,
} from "./system-share";

const record = (): SystemRecord => ({
  id: "sys-1", name: "Job Application", description: "Apply for jobs", objective: "Apply", instructions: "Be brief.",
  contextSources: [], outputFormat: { kind: "text" }, allowedTools: ["native:*"],
  version: 4, createdAt: 1, updatedAt: 2,
});

const SYSTEM = {
  id: "system-game-dev-team", name: "Game Dev Team", description: "Build a game together.",
  objective: "Ship a game.", instructions: "Plan, build, review.", contextSources: [],
  outputFormat: { kind: "text" }, allowedTools: [], builtin: true, version: 3, createdAt: 1, updatedAt: 2,
} as SystemRecord;

describe("system sharing", () => {
  it("exports only the editable fields, and an export imports back as a new System", () => {
    const text = systemExportText(record());
    expect(text).not.toContain("sys-1");
    expect(text).not.toContain("\"version\"");
    const imported = parseSystemImport(text);
    expect(imported?.name).toBe("Job Application");
    expect(imported).not.toHaveProperty("id");
  });

  it("rejects text that is not a System", () => {
    expect(parseSystemImport("not json")).toBeUndefined();
    expect(parseSystemImport(JSON.stringify({ name: "" }))).toBeUndefined();
    expect(parseSystemImport(JSON.stringify({ name: "Shared", instructions: "Do it." }))).toMatchObject({ name: "Shared" });
  });

  it("names the file after the System", () => {
    expect(systemShareFilename("Job Application!")).toBe("job-application.system.json");
    expect(systemShareFilename("---")).toBe("system.system.json");
  });
});

describe("try-system deep links", () => {
  it("builds a hash link and reads it back", () => {
    const link = trySystemLink("system-game-dev-team", "https://sanremes.app/");
    expect(link).toBe("https://sanremes.app/#try-system=system-game-dev-team");
    expect(parseTrySystemHash(new URL(link).hash)).toBe("system-game-dev-team");
  });

  it("rejects other hashes and empty ids", () => {
    expect(parseTrySystemHash("#signin=abc")).toBeNull();
    expect(parseTrySystemHash("#try-system=")).toBeNull();
    expect(parseTrySystemHash("")).toBeNull();
    expect(parseTrySystemHash("#try-system=a&b=c")).toBeNull();
  });
});

describe("system export and import", () => {
  it("exports editable fields only and imports them as a fresh System", () => {
    const text = exportSystemJson(SYSTEM);
    expect(text).not.toContain("system-game-dev-team");
    expect(text).not.toContain("\"version\"");
    const parsed = parseSystemImport(text);
    expect(parsed?.name).toBe("Game Dev Team");
    expect(parsed?.id).toBeUndefined();
    expect(systemExportFileName(SYSTEM)).toBe("game-dev-team.sanremes-system.json");
  });

  it("rejects text that is not a System", () => {
    expect(parseSystemImport("not json")).toBeUndefined();
    expect(parseSystemImport(JSON.stringify({ description: "no name" }))).toBeUndefined();
    expect(parseSystemImport(JSON.stringify({ name: "  " }))).toBeUndefined();
  });
});
