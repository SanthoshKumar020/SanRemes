import assert from "node:assert/strict";
import test from "node:test";
import { AGENT_TEMPLATES, templateById, templateSystemPrompt } from "./templates";

test("templates: five templates, each with a blurb, a prompt addition and a work mode", () => {
  assert.deepEqual(
    AGENT_TEMPLATES.map((template) => template.id),
    ["debug", "test", "docs", "data", "review"],
  );
  for (const template of AGENT_TEMPLATES) {
    assert.ok(template.name.length > 0);
    assert.ok(template.blurb.length > 0);
    assert.ok(template.systemPromptAddition.length > 0);
  }
  assert.equal(templateById("debug")?.workMode, "build");
  assert.equal(templateById("test")?.workMode, "build");
  assert.equal(templateById("docs")?.workMode, "build");
  assert.equal(templateById("data")?.workMode, "build");
  assert.equal(templateById("review")?.workMode, "chat");
});

test("templates: an unknown id resolves to nothing", () => {
  assert.equal(templateById("nope"), undefined);
});

test("templates: the system prompt is the base prompt plus the template's addition", () => {
  const prompt = templateSystemPrompt(templateById("review")!, "Base prompt.");
  assert.equal(prompt, "Base prompt.\n\nYou are reviewing, not changing. Read the code as a reviewer: correctness first, then clarity, then edge cases. List what must be fixed before this lands, what is worth fixing, and what is fine as it is. Do not change any files.");
});
