import { describe, expect, it } from "vitest";

import { suggestBots } from "./bot-suggest";

describe("suggestBots", () => {
  it("suggests the data engineer first for a CSV transformation task", () => {
    const top = suggestBots("Clean up this CSV and load it into our data warehouse");
    expect(top[0]?.bot.id).toBe("agency-data-engineer");
    expect(top[0]?.terms).toContain("csv");
  });

  it("suggests the code reviewer for a review request", () => {
    const ids = suggestBots("Review this pull request for security problems").map((entry) => entry.bot.id);
    expect(ids[0]).toBe("agency-code-reviewer");
  });

  it("finds the data engineer from its aliases alone", () => {
    const ids = suggestBots("fix our ETL pipeline").map((entry) => entry.bot.id);
    expect(ids).toContain("agency-data-engineer");
  });

  it("returns nothing for an empty, generic or meaningless query", () => {
    expect(suggestBots("")).toEqual([]);
    expect(suggestBots("the and of")).toEqual([]);
    expect(suggestBots("zxqv jklm")).toEqual([]);
  });

  it("caps the list at five and orders by score", () => {
    const top = suggestBots("write");
    expect(top.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < top.length; i++) expect(top[i - 1]!.score).toBeGreaterThanOrEqual(top[i]!.score);
    for (const entry of top) expect(entry.terms.length).toBeGreaterThan(0);
  });
});
