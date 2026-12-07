import { describe, expect, it } from "vitest";

import { BOTDIRECTORY_BOT_MANIFEST, BOTDIRECTORY_READY_BOTS, botdirectoryBotManifest } from "./botdirectory-bots";
import { READY_BOTS } from "./ready-bots";
import { READY_BOT_CATEGORIES } from "./ready-bots";
import { SANREMES_COLORS } from "./mascot";
import { MASCOT_BODY_IDS } from "../../shared/mascot-bodies";

describe("BotDirectory Job Bot seeds", () => {
  it("covers the 21 job, hiring and LinkedIn bots from the feed", () => {
    expect(BOTDIRECTORY_READY_BOTS).toHaveLength(21);
    expect(BOTDIRECTORY_BOT_MANIFEST).toHaveLength(21);
  });

  it("has unique botdirectory ids and a manifest entry for every seed", () => {
    const ids = BOTDIRECTORY_READY_BOTS.map((bot) => bot.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const bot of BOTDIRECTORY_READY_BOTS) {
      expect(bot.id.startsWith("botdirectory-")).toBe(true);
      const entry = botdirectoryBotManifest(bot.id);
      expect(entry).toBeDefined();
      expect(entry?.slug).toBe(bot.id.replace("botdirectory-", ""));
      expect(entry?.source).toBe(`https://botdirectory.ai/bots/${entry?.slug}/`);
      expect(entry?.contributor.length).toBeGreaterThan(0);
    }
    expect(botdirectoryBotManifest("no-such-bot")).toBeUndefined();
  });

  it("is wired into the ready-made bot gallery", () => {
    for (const bot of BOTDIRECTORY_READY_BOTS) {
      expect(READY_BOTS.find((candidate) => candidate.id === bot.id)).toBe(bot);
    }
  });

  it("meets the gallery's own rules for every seed", () => {
    for (const bot of BOTDIRECTORY_READY_BOTS) {
      expect(Object.keys(SANREMES_COLORS)).toContain(bot.look.color);
      expect(MASCOT_BODY_IDS).toContain(bot.look.mascotBody);
      expect(READY_BOT_CATEGORIES).toContain(bot.category);
      expect(bot.description.length).toBeLessThanOrEqual(120);
      expect(bot.tryAsking.length).toBeGreaterThanOrEqual(2);
      expect(new TextEncoder().encode(bot.soul).length).toBeLessThan(24_000);
      expect(bot.soul.length).toBeGreaterThan(200);
      expect(bot.routines ?? []).toEqual([]);
    }
  });

  it("promises no service SanRemes does not have", () => {
    for (const bot of BOTDIRECTORY_READY_BOTS) {
      expect(bot.soul).not.toMatch(/grok/i);
      expect(bot.soul).not.toContain("x.com");
      expect(bot.soul).not.toMatch(/\$\d/);
    }
  });
});
