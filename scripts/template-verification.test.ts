// The release gate for template verification: a release ships only when every template passes.
// The committed report (server/template-verification-report.json) is the evidence. This test
// checks the report is fresh for the current templates, that every recorded result passes under
// the templatePasses rule, and it recomputes the cheap offline layers (static, prompt) in-test
// so a stale or hand-edited report cannot slip through. The expensive layers (routing over all
// 966 prompts, the fixture dry-run) are computed by scripts/verify-templates.mts, which
// regenerates the report; the hash check forces a re-run whenever a template changes.

import { describe, expect, it } from "vitest";

import pkg from "../package.json" with { type: "json" };
import { READY_BOTS, type ReadyBot } from "../src/lib/ready-bots.ts";
import report from "../server/template-verification-report.json" with { type: "json" };
import {
  allTemplatesHash,
  collectionChecks,
  templatePasses,
  verifyTemplateStaticPrompt,
  type TemplateCheck,
} from "./template-verification.ts";

describe("template verification report", () => {
  it("covers every template and is fresh for the current definitions", () => {
    expect(report.templateCount, "re-run scripts/verify-templates.mts").toBe(READY_BOTS.length);
    expect(report.templateHash, "template definitions changed: re-run scripts/verify-templates.mts").toBe(allTemplatesHash());
    expect(report.version, "report predates the current version: re-run scripts/verify-templates.mts").toBe(pkg.version);
    const reported = new Set(report.results.map((result) => result.id));
    for (const bot of READY_BOTS) expect(reported.has(bot.id), `${bot.id} is missing from the report`).toBe(true);
  });

  it("passes every template, with a dry-run recorded for each", () => {
    expect(report.failures).toEqual([]);
    for (const result of report.results) {
      expect(result.pass, `${result.id} fails verification`).toBe(true);
      expect(templatePasses(result.checks as TemplateCheck[]), `${result.id} does not satisfy the pass rule`).toBe(true);
      expect(
        result.checks.some((entry) => entry.layer === "dry-run" && entry.pass),
        `${result.id} has no passing dry-run`,
      ).toBe(true);
    }
  });

  it("passes every collection check", () => {
    for (const entry of collectionChecks()) {
      expect(entry.pass, `collection check ${entry.name}: ${entry.detail}`).toBe(true);
    }
    for (const entry of report.collectionChecks) {
      expect(entry.pass, `recorded collection check ${entry.name}: ${entry.detail}`).toBe(true);
    }
  });

  it("recomputes the static and prompt layers green for every template", () => {
    for (const bot of READY_BOTS) {
      const checks = verifyTemplateStaticPrompt(bot);
      for (const entry of checks) {
        expect(entry.pass, `${bot.id} ${entry.name}: ${entry.detail}`).toBe(true);
      }
    }
  });
});

describe("templatePasses", () => {
  const passing = (layer: TemplateCheck["layer"], name: string): TemplateCheck =>
    ({ layer, name, pass: true, detail: "" });
  const failing = (layer: TemplateCheck["layer"], name: string): TemplateCheck =>
    ({ layer, name, pass: false, detail: "" });

  it("needs every static, prompt, and dry-run check plus one routing hit", () => {
    const base = [passing("static", "a"), passing("prompt", "b"), passing("dry-run", "c")];
    expect(templatePasses([...base, passing("routing", "r1"), failing("routing", "r2")])).toBe(true);
    expect(templatePasses([...base, failing("routing", "r1"), failing("routing", "r2")])).toBe(false);
    expect(templatePasses([...base, passing("routing", "r1")])).toBe(true);
    expect(templatePasses([passing("static", "a"), failing("prompt", "b"), passing("routing", "r1")])).toBe(false);
    expect(templatePasses([failing("static", "a"), passing("prompt", "b"), passing("routing", "r1")])).toBe(false);
    expect(templatePasses([passing("static", "a"), passing("prompt", "b"), failing("dry-run", "c"), passing("routing", "r1")])).toBe(false);
    expect(templatePasses([passing("static", "a"), passing("prompt", "b")])).toBe(false);
  });
});

describe("verifyTemplateStaticPrompt", () => {
  const plant = READY_BOTS.find((bot) => bot.id === "plant-care")!;

  it("fails the checks a broken template breaks, and names them", () => {
    const broken = { ...plant, soul: "too short", category: "not-a-category", tryAsking: ["one prompt"] } as unknown as ReadyBot;
    const names = new Map(verifyTemplateStaticPrompt(broken).map((entry) => [entry.name, entry.pass]));
    expect(names.get("soul-length")).toBe(false);
    expect(names.get("category-valid")).toBe(false);
    expect(names.get("try-asking-count")).toBe(false);
  });

  it("passes the prompt checks for a well-formed template", () => {
    const names = new Map(verifyTemplateStaticPrompt(plant).map((entry) => [entry.name, entry.pass]));
    expect(names.get("soul-section-present")).toBe(true);
    expect(names.get("soul-reaches-model")).toBe(true);
  });
});
