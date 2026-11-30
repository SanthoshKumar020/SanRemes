// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { OUTCOME_TEMPLATES } from "./outcome-templates";
import type { SavedTemplate } from "./saved-templates";

const cleanCsv = OUTCOME_TEMPLATES.find((template) => template.id === "clean-csv")!;
const finance = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-finance-review")!;

type SavedTemplatesModule = typeof import("./saved-templates");
type SavedTemplatesApi = (path: string, init?: { method?: string; body?: string }) => Promise<unknown>;
let apiMock: Mock<SavedTemplatesApi>;
let getResponse: unknown = { templates: [] };
let mod: SavedTemplatesModule;

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  getResponse = { templates: [] };
  apiMock = vi.fn(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === "/api/saved-templates" && (init?.method ?? "GET") === "GET") return getResponse;
    return {};
  });
  vi.doMock("@/state/store", () => ({ api: (...args: Parameters<SavedTemplatesApi>) => apiMock(...args) }));
  mod = await import("./saved-templates");
});

const posted = () => apiMock.mock.calls
  .filter(([path, init]) => path === "/api/saved-templates" && init?.method === "POST")
  .map(([, init]) => JSON.parse(String(init?.body)) as SavedTemplate);

describe("saved templates", () => {
  it("saves a run as instructions, bot, and input kinds — never files or paths — and posts it to the server", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    expect(saved.name).toBe("Weekly finance review");
    expect(saved.targetId).toBe("system-personal-finance");
    expect(saved.inputs).toEqual([{ id: "budget", kind: "file", label: "A budget file" }]);
    expect(JSON.stringify(saved)).not.toContain("/files/");
    expect(mod.listSavedTemplates()).toEqual([saved]);
    expect(posted()).toEqual([saved]);
  });

  it("saves the CSV job with the step that asks for the person's own file, not the sample step", () => {
    const saved = mod.saveTemplateFromOutcome(cleanCsv);
    expect(saved.firstTask).toBe(cleanCsv.firstTaskWithoutSample);
    expect(saved.firstTask).not.toContain("sample messy sales file");
    const asTemplate = mod.savedAsOutcomeTemplate(saved);
    expect(asTemplate.id).toBe(saved.id);
    expect(asTemplate.sampleFile).toBeUndefined();
  });

  it("saving the same template again replaces the earlier copy, on the server too", () => {
    const first = mod.saveTemplateFromOutcome(finance);
    const second = mod.saveTemplateFromOutcome(finance);
    expect(mod.listSavedTemplates()).toHaveLength(1);
    expect(mod.listSavedTemplates()[0]?.id).toBe(second.id);
    expect(mod.listSavedTemplates()[0]?.id).not.toBe(first.id);
    expect(posted()).toHaveLength(2);
  });

  it("deletes a saved template, on the server too", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    mod.deleteSavedTemplate(saved.id);
    expect(mod.listSavedTemplates()).toEqual([]);
    expect(apiMock).toHaveBeenCalledWith(`/api/saved-templates/${saved.id}`, expect.objectContaining({ method: "DELETE" }));
  });

  it("loads the server's list, and ignores junk in it", async () => {
    const serverEntry: SavedTemplate = {
      id: "saved-server", name: "Weekly finance review", kind: "system", targetId: "system-personal-finance",
      firstTask: "Ask me to attach the budget file.", outcome: "A weekly finance review",
      inputs: [{ id: "budget", kind: "file", label: "A budget file" }],
      sourceTemplateId: "weekly-finance-review", createdAt: 1000,
    };
    getResponse = { templates: [serverEntry, { id: "junk" }, "nope", null] };
    await mod.refreshSavedTemplates();
    expect(mod.listSavedTemplates()).toEqual([serverEntry]);
  });

  it("moves browser-saved templates to the server once, then drops the browser copy", async () => {
    const legacy = mod.saveTemplateFromOutcome(finance);
    localStorage.setItem("sanremes.savedTemplates.v1", JSON.stringify([legacy]));
    apiMock.mockClear();
    await mod.refreshSavedTemplates();
    expect(posted()).toEqual([legacy]);
    expect(localStorage.getItem("sanremes.savedTemplates.v1")).toBeNull();
  });

  it("keeps the last list when the server cannot be reached", async () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    apiMock.mockRejectedValue(new Error("down"));
    await mod.refreshSavedTemplates();
    expect(mod.listSavedTemplates()).toEqual([saved]);
  });
});
