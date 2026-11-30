import { describe, expect, it } from "vitest";

import { PREBUILT_SYSTEM_IDS } from "../../server/systems/prebuilt";
import { OUTCOME_TEMPLATES, outcomeTemplate } from "./outcome-templates";
import { readyBot } from "./ready-bots";

describe("OUTCOME_TEMPLATES", () => {
  it("ships eleven finished jobs, each with a team or bot and its first step", () => {
    expect(OUTCOME_TEMPLATES).toHaveLength(11);
    const ids = new Set<string>();
    for (const template of OUTCOME_TEMPLATES) {
      expect(template.id.length).toBeGreaterThan(0);
      expect(ids.has(template.id)).toBe(false);
      ids.add(template.id);
      expect(template.name.length).toBeGreaterThan(0);
      expect(template.outcome.length).toBeGreaterThan(0);
      expect(template.firstTask.length).toBeGreaterThan(0);
    }
  });

  it("points every template at a bot or team that exists", () => {
    for (const template of OUTCOME_TEMPLATES) {
      if (template.kind === "bot") expect(readyBot(template.targetId)?.id).toBe(template.targetId);
      else expect((PREBUILT_SYSTEM_IDS as readonly string[]).includes(template.targetId)).toBe(true);
    }
  });

  it("covers the jobs the home page promises", () => {
    expect(outcomeTemplate("ship-feature")?.targetId).toBe("system-engineering-team");
    expect(outcomeTemplate("weekly-finance-review")?.targetId).toBe("system-personal-finance");
    expect(outcomeTemplate("launch-campaign")?.targetId).toBe("system-100x-marketing");
    expect(outcomeTemplate("clean-csv")?.targetId).toBe("agency-data-engineer");
    expect(outcomeTemplate("weekly-review")?.targetId).toBe("ops");
    expect(outcomeTemplate("weekly-posts")?.targetId).toBe("social");
    expect(outcomeTemplate("review-code")?.targetId).toBe("system-code-review");
    expect(outcomeTemplate("review-resume")?.targetId).toBe("writer");
    expect(outcomeTemplate("make-invoice")?.targetId).toBe("writer");
    expect(outcomeTemplate("study-plan")?.targetId).toBe("study");
    expect(outcomeTemplate("write-social-posts")?.targetId).toBe("writer");
    expect(outcomeTemplate("no-such-job")).toBeUndefined();
  });

  it("ships the messy-file job with its sample and its fallback ask", () => {
    const csv = outcomeTemplate("clean-csv");
    expect(csv?.sampleFile).toEqual({ name: "messy-sales.csv", url: "/samples/messy-sales.csv" });
    expect(csv?.firstTask).toContain("sample messy sales file I attached");
    expect(csv?.firstTaskWithoutSample).toContain("Ask me to attach it");
    expect(outcomeTemplate("weekly-posts")?.requires).toBe("postiz");
    expect(outcomeTemplate("ship-feature")?.requires).toBeUndefined();
  });

  it("carries no personal details of any person", () => {
    const text = OUTCOME_TEMPLATES.map((template) => `${template.name} ${template.outcome} ${template.firstTask} ${template.firstTaskWithoutSample ?? ""}`).join("\n");
    expect(text).not.toMatch(/swache|karthikeyan|santhosh|vaniyambadi|2\.3\s*(yrs|years)|3\.6\s*lpa|6\s*lpa/i);
  });
});

  it("ships the student and small-business packs without duplicating an existing job", () => {
    expect(outcomeTemplate("review-resume")?.inputs).toEqual([{ id: "resume", kind: "file", label: "A resume file" }]);
    expect(outcomeTemplate("make-invoice")?.firstTask).toContain("Ask me for my business name");
    expect(outcomeTemplate("study-plan")?.firstTask).toContain("quiz me at the end");
    expect(outcomeTemplate("write-social-posts")?.requires).toBeUndefined();
    expect(outcomeTemplate("weekly-posts")?.requires).toBe("postiz");
  });
