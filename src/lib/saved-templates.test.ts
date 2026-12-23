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

  it("saves the prompt actually sent, when the caller passes it", () => {
    const saved = mod.saveTemplateFromOutcome(cleanCsv, { firstTask: "Clean my own file, my way.", name: "My CSV clean-up" });
    expect(saved.firstTask).toBe("Clean my own file, my way.");
    expect(saved.name).toBe("My CSV clean-up");
  });

  it("finds the thread's first user message and strips its attachment references", () => {
    expect(mod.firstSentPrompt([])).toBeUndefined();
    expect(mod.firstSentPrompt([{ role: "bot", text: "hello" }])).toBeUndefined();
    expect(mod.firstSentPrompt([
      { role: "user", text: "Clean my file.\n\n<attached-file path=\"/files/a.csv\" name=\"a.csv\" />" },
      { role: "user", text: "a later message" },
    ])).toBe("Clean my file.");
    expect(mod.firstSentPrompt([
      { role: "user", text: "   " },
      { role: "user", text: "The real one." },
    ])).toBe("The real one.");
    expect(mod.firstSentPrompt([
      { role: "user", text: "Do this.\n\n<pasted-text index=\"1\">\nnotes\n</pasted-text>" },
    ])).toBe("Do this.");
  });

  it("updates a saved template's name and first message, refusing blanks and unknown ids", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    const updated = mod.updateSavedTemplate(saved.id, { name: "Friday money check", firstTask: "Ask for my budget, then review it." });
    expect(updated?.name).toBe("Friday money check");
    expect(updated?.firstTask).toBe("Ask for my budget, then review it.");
    expect(mod.listSavedTemplates()[0]?.firstTask).toBe("Ask for my budget, then review it.");
    expect(mod.updateSavedTemplate(saved.id, { name: "  " })).toBeNull();
    expect(mod.updateSavedTemplate("missing", { name: "x" })).toBeNull();
    expect(mod.listSavedTemplates()[0]?.name).toBe("Friday money check");
  });

  it("deletes a saved template, and ignores stored junk", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    mod.deleteSavedTemplate(saved.id);
    expect(mod.listSavedTemplates()).toEqual([]);
    localStorage.setItem("sanremes.savedTemplates.v1", JSON.stringify([{ id: "junk" }, "nope", null]));
    expect(mod.listSavedTemplates()).toEqual([]);
    localStorage.setItem("sanremes.savedTemplates.v1", "not json");
    expect(mod.listSavedTemplates()).toEqual([]);
  });
});

describe("editing a saved template", () => {
  it("renames a job and rewrites its opening step and inputs", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    const updated = mod.updateSavedTemplate(saved.id, {
      name: "Friday money check",
      firstTask: "Review my spending this week.",
      inputs: [{ id: "budget", kind: "file", label: "This week's budget file" }],
    });
    expect(updated?.name).toBe("Friday money check");
    expect(updated?.firstTask).toBe("Review my spending this week.");
    expect(updated?.inputs).toEqual([{ id: "budget", kind: "file", label: "This week's budget file" }]);
    expect(updated?.targetId).toBe("system-personal-finance");
    expect(mod.listSavedTemplates()).toEqual([updated]);
  });

  it("refuses a blank name or a malformed input and leaves the job untouched", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    expect(mod.updateSavedTemplate(saved.id, { name: "   " })).toBeNull();
    expect(mod.updateSavedTemplate(saved.id, { inputs: [{ id: "x", kind: "email", label: "x" }] as never })).toBeNull();
    expect(mod.updateSavedTemplate("missing", { name: "New" })).toBeNull();
    expect(mod.listSavedTemplates()).toEqual([saved]);
  });
});

describe("sharing a saved template as a file", () => {
  it("exports a job and imports it back as a new saved job", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    const file = mod.exportSavedTemplate(saved);
    expect(JSON.parse(file).format).toBe("sanremes.saved-template");
    expect(JSON.parse(file).version).toBe(1);
    const imported = mod.importSavedTemplate(file);
    expect(imported.name).toBe(saved.name);
    expect(imported.firstTask).toBe(saved.firstTask);
    expect(imported.inputs).toEqual(saved.inputs);
    expect(imported.id).not.toBe(saved.id);
    expect(mod.listSavedTemplates()).toHaveLength(1);
    expect(mod.listSavedTemplates()[0]?.id).toBe(imported.id);
  });

  it("round-trips an edited job, so what was shared is what was edited", () => {
    const saved = mod.saveTemplateFromOutcome(finance);
    const updated = mod.updateSavedTemplate(saved.id, { name: "Friday money check" })!;
    const imported = mod.importSavedTemplate(mod.exportSavedTemplate(updated));
    expect(imported.name).toBe("Friday money check");
    expect(imported.sourceTemplateId).toBe(saved.sourceTemplateId);
  });

  it("shares the job as plain text the other side can paste and import, with no file paths in it", () => {
    const saved = mod.saveTemplateFromOutcome(cleanCsv);
    const shared = mod.exportSavedTemplate(saved);
    expect(shared).not.toContain("/files/");
    expect(shared).not.toContain("messy-sales.csv");
    const imported = mod.parseSavedTemplateExport(shared);
    expect(imported.name).toBe(saved.name);
    expect(imported.firstTask).toBe(saved.firstTask);
    expect(imported.inputs).toEqual(saved.inputs);
  });

  it("refuses files that are not a saved template", () => {
    expect(() => mod.parseSavedTemplateExport("not json")).toThrow("not a template file");
    expect(() => mod.parseSavedTemplateExport(JSON.stringify({ format: "other", version: 1, template: {} }))).toThrow("not a template file");
    expect(() => mod.parseSavedTemplateExport(JSON.stringify({ format: "sanremes.saved-template", version: 99, template: {} }))).toThrow("not a template file");
    expect(() => mod.importSavedTemplate(JSON.stringify({ format: "sanremes.saved-template", version: 1, template: { id: "junk" } }))).toThrow("not a template file");
    expect(mod.listSavedTemplates()).toEqual([]);
  });
});
