import assert from "node:assert/strict";
import test from "node:test";
import { AGENT_TEMPLATES, resolveTemplatePreset, templateById, templateSystemPrompt } from "./templates";
import type { BotPreset } from "./botApi";

const PRESETS: BotPreset[] = [
  { id: "p1", name: "Debug Doctor" },
  { id: "p2", name: "Test Writer" },
  { id: "p3", name: "Docs Scribe" },
  { id: "p4", name: "Data Analyst" },
  { id: "p5", name: "Code Reviewer" },
];

test("templates: five templates, each with a blurb, a prompt addition and a work mode", () => {
  assert.deepEqual(
    AGENT_TEMPLATES.map((template) => template.id),
    ["debug", "test", "docs", "data", "review"],
  );
  for (const template of AGENT_TEMPLATES) {
    assert.ok(template.name.length > 0);
    assert.ok(template.blurb.length > 0);
    assert.ok(template.systemPromptAddition.length > 0);
    assert.ok(template.presetMatch.length > 0);
    assert.ok(template.presetNote.length > 0);
  }
  assert.equal(templateById("debug")?.workMode, "build");
  assert.equal(templateById("test")?.workMode, "build");
  assert.equal(templateById("docs")?.workMode, "build");
  assert.equal(templateById("data")?.workMode, "build");
  assert.equal(templateById("review")?.workMode, "chat");
});

test("templates: each template resolves to the installed preset its name matches", () => {
  assert.equal(resolveTemplatePreset(templateById("debug")!, PRESETS)?.id, "p1");
  assert.equal(resolveTemplatePreset(templateById("test")!, PRESETS)?.id, "p2");
  assert.equal(resolveTemplatePreset(templateById("docs")!, PRESETS)?.id, "p3");
  assert.equal(resolveTemplatePreset(templateById("data")!, PRESETS)?.id, "p4");
  assert.equal(resolveTemplatePreset(templateById("review")!, PRESETS)?.id, "p5");
});

test("templates: matching is case-insensitive and returns null when nothing matches", () => {
  const presets: BotPreset[] = [{ id: "x", name: "DEBUG helper" }];
  assert.equal(resolveTemplatePreset(templateById("debug")!, presets)?.id, "x");
  assert.equal(resolveTemplatePreset(templateById("test")!, presets), null);
  assert.equal(resolveTemplatePreset(templateById("test")!, []), null);
});

test("templates: an unknown id resolves to nothing", () => {
  assert.equal(templateById("nope"), undefined);
});

test("templates: the system prompt is the base prompt plus the template's addition", () => {
  const prompt = templateSystemPrompt(templateById("review")!, "Base prompt.");
  assert.equal(prompt, "Base prompt.\n\nYou are reviewing, not changing. Read the code as a reviewer: correctness first, then clarity, then edge cases. List what must be fixed before this lands, what is worth fixing, and what is fine as it is. Do not change any files.");
});
