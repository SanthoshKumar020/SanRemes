import { describe, expect, it } from "vitest";

import { READY_BOT_CATEGORIES, READY_BOTS } from "../ready-bots.ts";
import { isSanRemesColor } from "../../../shared/wire.ts";
import { MASCOT_BODY_IDS } from "../../../shared/mascot-bodies.ts";
import { AGENCY_BOT_MANIFEST, AGENCY_READY_BOTS, agencyBotManifest } from "./index.ts";

describe("agency bot templates", () => {
  it("has exactly 283 templates", () => {
    expect(AGENCY_READY_BOTS).toHaveLength(283);
    expect(AGENCY_BOT_MANIFEST).toHaveLength(283);
  });

  it("every template has non-empty id, name, title, description, and soul", () => {
    for (const bot of AGENCY_READY_BOTS) {
      expect(bot.id.trim()).not.toBe("");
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
    for (const bot of AGENCY_READY_BOTS) {
      expect(READY_BOT_CATEGORIES).toContain(bot.category);
      expect(isSanRemesColor(bot.look.color)).toBe(true);
      expect(MASCOT_BODY_IDS).toContain(bot.look.mascotBody);
      expect(bot.tryAsking).toHaveLength(3);
      for (const prompt of bot.tryAsking) expect(prompt.trim()).not.toBe("");
    }
  });

  it("names are unique across the agency set", () => {
    const names = AGENCY_READY_BOTS.map((bot) => bot.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("manifest covers every division with the expected counts", () => {
    const expected: Record<string, number> = {
      academic: 6,
      design: 10,
      engineering: 66,
      finance: 5,
      "game-development": 21,
      gis: 13,
      healthcare: 3,
      marketing: 37,
      "paid-media": 7,
      product: 6,
      "project-management": 7,
      research: 1,
      sales: 9,
      security: 12,
      "spatial-computing": 6,
      specialized: 59,
      support: 6,
      testing: 9,
    };
    const counts = new Map<string, number>();
    for (const entry of AGENCY_BOT_MANIFEST) {
      counts.set(entry.division, (counts.get(entry.division) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual(expected);
  });

  it("ids are unique, appear once in READY_BOTS, and lead the gallery in order", () => {
    const ids = AGENCY_READY_BOTS.map((bot) => bot.id);
    expect(new Set(ids).size).toBe(ids.length);
    const allIds = READY_BOTS.map((bot) => bot.id);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(READY_BOTS.slice(0, AGENCY_READY_BOTS.length)).toEqual(AGENCY_READY_BOTS);
  });

  it("partner ids point at templates in this set", () => {
    const ids = new Set(AGENCY_READY_BOTS.map((bot) => bot.id));
    for (const bot of AGENCY_READY_BOTS) {
      if (bot.partner) expect(ids.has(bot.partner)).toBe(true);
    }
  });

  it("manifest entries match the templates one to one", () => {
    const templateIds = AGENCY_READY_BOTS.map((bot) => bot.id).sort();
    const manifestIds = AGENCY_BOT_MANIFEST.map((entry) => entry.id).sort();
    expect(manifestIds).toEqual(templateIds);
    for (const bot of AGENCY_READY_BOTS) {
      const entry = agencyBotManifest(bot.id);
      expect(entry).toBeDefined();
      expect(entry?.description).toBe(bot.description);
      expect(entry?.division.trim()).not.toBe("");
      expect(entry?.divisionIcon.trim()).not.toBe("");
      expect(entry?.divisionColor).toMatch(/^#[0-9A-F]{6}$/);
      expect(entry?.source).toMatch(/^(?:[a-z0-9-]+\/)+[a-z0-9-]+\.md$/);
    }
  });

  it("the Data Engineer template covers the SanRemes data stack", () => {
    const bot = AGENCY_READY_BOTS.find((candidate) => candidate.id === "agency-data-engineer");
    expect(bot).toBeDefined();
    for (const term of ["PySpark", "Databricks", "Delta Lake", "AWS Glue", "medallion"]) {
      expect(bot?.soul).toContain(term);
    }
  });
});
