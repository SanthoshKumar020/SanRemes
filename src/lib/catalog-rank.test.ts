import { describe, expect, it } from "vitest";

import { rankCatalog } from "./catalog-rank";

describe("rankCatalog", () => {
  it("shows nothing when no app is connected and nothing was viewed: the gallery's own order stands", () => {
    expect(rankCatalog({ configuredApps: new Set(), recentIds: [] })).toEqual([]);
  });

  it("ranks a bot whose apps are connected, and says so", () => {
    const ranked = rankCatalog({ configuredApps: new Set(["gmail"]), recentIds: [] });
    const inbox = ranked.find((entry) => entry.bot.id === "inbox");
    expect(inbox).toBeDefined();
    expect(inbox?.reasons).toEqual(["apps"]);
    expect(inbox?.score).toBe(7);
    expect(ranked[0]?.score).toBe(7);
    expect(ranked.every((entry) => entry.reasons.includes("apps"))).toBe(true);
  });

  it("ranks a recently viewed bot, newest first", () => {
    const ranked = rankCatalog({ configuredApps: new Set(), recentIds: ["plant-care", "travel"] });
    expect(ranked.map((entry) => entry.bot.id)).toEqual(["plant-care", "travel"]);
    expect(ranked[0]?.reasons).toEqual(["recent"]);
  });

  it("lets a connected app beat a recent view, and names both reasons when they meet", () => {
    const ranked = rankCatalog({ configuredApps: new Set(["gmail"]), recentIds: ["inbox"] });
    expect(ranked[0]?.bot.id).toBe("inbox");
    expect(ranked[0]?.reasons).toEqual(["apps", "recent"]);
  });

  it("never lets one category fill the row", () => {
    const ranked = rankCatalog({
      configuredApps: new Set(),
      recentIds: ["agency-data-engineer", "agency-code-reviewer", "agency-frontend-developer", "agency-backend-architect", "agency-ai-engineer"],
    });
    expect(ranked.filter((entry) => entry.bot.category === "work")).toHaveLength(2);
    expect(ranked).toHaveLength(2);
  });

  it("keeps at most six, best first", () => {
    const ranked = rankCatalog({
      configuredApps: new Set(["gmail", "github", "discord", "slack", "googlecalendar", "notion", "linear", "figma", "gong", "hubspot", "postiz"]),
      recentIds: [],
    });
    expect(ranked.length).toBeLessThanOrEqual(6);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1]!.score).toBeGreaterThanOrEqual(ranked[i]!.score);
  });
});
