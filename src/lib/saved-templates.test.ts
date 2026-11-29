// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";

import { OUTCOME_TEMPLATES } from "./outcome-templates";
import { deleteSavedTemplate, listSavedTemplates, saveTemplateFromOutcome, savedAsOutcomeTemplate } from "./saved-templates";

const cleanCsv = OUTCOME_TEMPLATES.find((template) => template.id === "clean-csv")!;
const finance = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-finance-review")!;

beforeEach(() => {
  localStorage.clear();
});

describe("saved templates", () => {
  it("saves a run as instructions, bot, and input kinds — never files or paths", () => {
    const saved = saveTemplateFromOutcome(finance);
    expect(saved.name).toBe("Weekly finance review");
    expect(saved.targetId).toBe("system-personal-finance");
    expect(saved.inputs).toEqual([{ id: "budget", kind: "file", label: "A budget file" }]);
    expect(JSON.stringify(saved)).not.toContain("/files/");
    expect(listSavedTemplates()).toEqual([saved]);
  });

  it("saves the CSV job with the step that asks for the person's own file, not the sample step", () => {
    const saved = saveTemplateFromOutcome(cleanCsv);
    expect(saved.firstTask).toBe(cleanCsv.firstTaskWithoutSample);
    expect(saved.firstTask).not.toContain("sample messy sales file");
    const asTemplate = savedAsOutcomeTemplate(saved);
    expect(asTemplate.id).toBe(saved.id);
    expect(asTemplate.sampleFile).toBeUndefined();
  });

  it("saving the same template again replaces the earlier copy", () => {
    const first = saveTemplateFromOutcome(finance);
    const second = saveTemplateFromOutcome(finance);
    expect(listSavedTemplates()).toHaveLength(1);
    expect(listSavedTemplates()[0]?.id).toBe(second.id);
    expect(listSavedTemplates()[0]?.id).not.toBe(first.id);
  });

  it("deletes a saved template, and ignores stored junk", () => {
    const saved = saveTemplateFromOutcome(finance);
    deleteSavedTemplate(saved.id);
    expect(listSavedTemplates()).toEqual([]);
    localStorage.setItem("sanremes.savedTemplates.v1", JSON.stringify([{ id: "junk" }, "nope", null]));
    expect(listSavedTemplates()).toEqual([]);
    localStorage.setItem("sanremes.savedTemplates.v1", "not json");
    expect(listSavedTemplates()).toEqual([]);
  });
});
