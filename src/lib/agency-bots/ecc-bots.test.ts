import { describe, expect, it } from "vitest";

import { READY_BOT_CATEGORIES, READY_BOTS } from "../ready-bots.ts";
import { isSanRemesColor } from "../../../shared/wire.ts";
import { MASCOT_BODY_IDS } from "../../../shared/mascot-bodies.ts";
import { AGENCY_READY_BOTS } from "./index.ts";
import { ECC_BOT_MANIFEST, ECC_READY_BOTS, eccBotManifest } from "./ecc.ts";

describe("ECC bot templates", () => {
  it("has exactly 10 templates", () => {
    expect(ECC_READY_BOTS).toHaveLength(10);
    expect(ECC_BOT_MANIFEST).toHaveLength(10);
  });

  it("every template has non-empty id, name, title, description, and soul", () => {
    for (const bot of ECC_READY_BOTS) {
      expect(bot.id.trim()).not.toBe("");
      expect(bot.id.startsWith("ecc-")).toBe(true);
      expect(bot.name.trim()).not.toBe("");
      expect(bot.title.trim()).not.toBe("");
      expect(bot.description.trim()).not.toBe("");
      expect(bot.description.length).toBeLessThanOrEqual(120);
      expect(bot.soul.trim()).not.toBe("");
      expect(bot.soul.length).toBeGreaterThan(200);
      expect(new TextEncoder().encode(bot.soul).length).toBeLessThan(24_000);
    }
  });

  it("every template has a valid category, color, mascot body, and three prompts to try", () => {
    for (const bot of ECC_READY_BOTS) {
      expect(READY_BOT_CATEGORIES).toContain(bot.category);
      expect(isSanRemesColor(bot.look.color)).toBe(true);
      expect(MASCOT_BODY_IDS).toContain(bot.look.mascotBody);
      expect(bot.tryAsking).toHaveLength(3);
      for (const prompt of bot.tryAsking) expect(prompt.trim()).not.toBe("");
      expect(Array.isArray(bot.apps)).toBe(true);
    }
  });

  it("ids are unique and do not collide with the built-in or agency ready bots", () => {
    const ids = ECC_READY_BOTS.map((bot) => bot.id);
    expect(new Set(ids).size).toBe(ids.length);
    const builtIn = new Set(READY_BOTS.map((bot) => bot.id));
    const agency = new Set(AGENCY_READY_BOTS.map((bot) => bot.id));
    for (const id of ids) {
      expect(builtIn.has(id)).toBe(false);
      expect(agency.has(id)).toBe(false);
    }
  });

  it("partner ids point at templates in this set", () => {
    const ids = new Set(ECC_READY_BOTS.map((bot) => bot.id));
    for (const bot of ECC_READY_BOTS) {
      if (bot.partner) expect(ids.has(bot.partner)).toBe(true);
    }
  });

  it("manifest entries match the templates one to one", () => {
    const templateIds = ECC_READY_BOTS.map((bot) => bot.id).sort();
    const manifestIds = ECC_BOT_MANIFEST.map((entry) => entry.id).sort();
    expect(manifestIds).toEqual(templateIds);
    for (const bot of ECC_READY_BOTS) {
      const entry = eccBotManifest(bot.id);
      expect(entry).toBeDefined();
      expect(entry?.description).toBe(bot.description);
      expect(entry?.division.trim()).not.toBe("");
      expect(entry?.divisionIcon.trim()).not.toBe("");
      expect(entry?.divisionColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(entry?.source).toMatch(/^[a-z-]+\/[a-z-]+\.md$/);
    }
  });

  it("the loop operator covers stall detection and the harness optimizer covers eval grading", () => {
    const loop = ECC_READY_BOTS.find((bot) => bot.id === "ecc-loop-operator");
    expect(loop?.soul).toContain("stall");
    expect(loop?.soul).toContain("retry storm");
    const tuner = ECC_READY_BOTS.find((bot) => bot.id === "ecc-harness-optimizer");
    expect(tuner?.soul).toContain("pass@k");
    expect(tuner?.soul).toContain("pass^k");
  });
});
