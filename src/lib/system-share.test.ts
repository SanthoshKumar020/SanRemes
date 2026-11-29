import { describe, expect, it } from "vitest";

import type { SystemRecord } from "../../shared/systems";
import { parseSystemImport, systemExportText, systemShareFilename } from "./system-share";

const record = (): SystemRecord => ({
  id: "sys-1", name: "Job Application", description: "Apply for jobs", objective: "Apply", instructions: "Be brief.",
  contextSources: [], outputFormat: { kind: "text" }, allowedTools: ["native:*"],
  version: 4, createdAt: 1, updatedAt: 2,
});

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
