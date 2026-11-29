import { describe, expect, it } from "vitest";

import type { ConfigStatus } from "@/state/config-status";
import { OUTCOME_TEMPLATES } from "./outcome-templates";
import { READY_BOTS } from "./ready-bots";
import { configuredAppSlugs, readyBotBadges, templateBadges } from "./bot-capabilities";

const labels = new Map([["postiz", "Postiz"], ["gmail", "Gmail"]]);

describe("configuredAppSlugs", () => {
  it("collects only the entries carrying configured: true", () => {
    expect(configuredAppSlugs({ postiz: { configured: true }, xai: { configured: false }, groq: { configured: true } } as unknown as ConfigStatus)).toEqual(
      new Set(["postiz", "groq"]),
    );
    expect(configuredAppSlugs(null)).toEqual(new Set());
  });
});

describe("templateBadges", () => {
  it("names the file the finance job reads, and nothing else when it needs nothing", () => {
    const finance = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-finance-review")!;
    expect(templateBadges(finance, { appLabels: labels })).toEqual([{ kind: "files" }]);
    const ship = OUTCOME_TEMPLATES.find((template) => template.id === "ship-feature")!;
    expect(templateBadges(ship, { appLabels: labels })).toEqual([]);
  });

  it("names the folder the code review reads", () => {
    const review = OUTCOME_TEMPLATES.find((template) => template.id === "review-code")!;
    expect(templateBadges(review, { appLabels: labels })).toEqual([{ kind: "files" }]);
  });

  it("asks for Postiz only while it is not connected", () => {
    const posts = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-posts")!;
    expect(templateBadges(posts, { appLabels: labels })).toEqual([
      { kind: "app", slug: "postiz", label: "Postiz", required: true },
    ]);
    expect(templateBadges(posts, { configuredApps: new Set(["postiz"]), appLabels: labels })).toEqual([]);
    expect(templateBadges(posts, { appLabels: new Map() })).toEqual([
      { kind: "app", slug: "postiz", label: "Postiz", required: true },
    ]);
  });

  it("says the bot will ask before editing only when its mode is known and ask", () => {
    const finance = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-finance-review")!;
    expect(templateBadges(finance, { bot: { approvalMode: "ask" } })).toEqual([
      { kind: "files" }, { kind: "ask" },
    ]);
    expect(templateBadges(finance, { bot: { approvalMode: "auto" } })).toEqual([{ kind: "files" }]);
    expect(templateBadges(finance, {})).toEqual([{ kind: "files" }]);
  });
});

describe("readyBotBadges", () => {
  it("names unconnected suggested apps as suggestions, never requirements", () => {
    const bot = READY_BOTS.find((candidate) => (candidate.apps ?? []).length > 0)!;
    const badges = readyBotBadges(bot, { appLabels: labels });
    expect(badges.length).toBeGreaterThan(0);
    expect(badges.every((badge) => badge.kind === "app" && badge.required === false)).toBe(true);
    expect(readyBotBadges(bot, { configuredApps: new Set(bot.apps), appLabels: labels })).toEqual([]);
  });
});
