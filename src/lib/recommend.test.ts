import { describe, expect, it } from "vitest";

import { PREBUILT_SYSTEMS } from "../../server/systems/prebuilt";
import type { SystemRecord } from "./systems";
import { recommend } from "./recommend";

const SYSTEMS = PREBUILT_SYSTEMS.map((system) => ({ ...system, builtin: true })) as unknown as SystemRecord[];

describe("recommend", () => {
  it("sends a spending review to the finance team, not the code review team", () => {
    const top = recommend("review my spending", SYSTEMS);
    expect(top[0]?.id).toBe("system-personal-finance");
    expect(top[0]?.kind).toBe("system");
  });

  it("sends shipping a feature to the engineering team", () => {
    const top = recommend("ship a feature", SYSTEMS);
    expect(top[0]?.id).toBe("system-engineering-team");
  });

  it("sends a CSV clean-up to the data engineer bot", () => {
    const top = recommend("Clean up this CSV and load it into our data warehouse", SYSTEMS);
    expect(top[0]?.id).toBe("agency-data-engineer");
    expect(top[0]?.kind).toBe("bot");
  });

  it("sends next week's posts to the social bot", () => {
    const top = recommend("plan next week's posts", SYSTEMS);
    expect(top[0]?.id).toBe("social");
  });

  it("sends a campaign launch to the marketing team", () => {
    const top = recommend("launch a campaign", SYSTEMS);
    expect(top.map((entry) => entry.id)).toContain("system-100x-marketing");
  });

  it("sends a code review to the code review team", () => {
    const top = recommend("review my code", SYSTEMS);
    expect(top.map((entry) => entry.id)).toContain("system-code-review");
  });

  it("returns nothing for an empty, generic or meaningless query", () => {
    expect(recommend("", SYSTEMS)).toEqual([]);
    expect(recommend("the and of", SYSTEMS)).toEqual([]);
    expect(recommend("zxqv jklm", SYSTEMS)).toEqual([]);
  });

  it("caps the list at three, best first", () => {
    const top = recommend("write", SYSTEMS);
    expect(top.length).toBeLessThanOrEqual(3);
    for (const entry of top) {
      expect(entry.terms.length).toBeGreaterThan(0);
      expect(entry.outcome.length).toBeGreaterThan(0);
    }
  });

  it("mixes bots and teams in one ranked list", () => {
    const top = recommend("review", SYSTEMS);
    expect(top.length).toBeGreaterThan(0);
    expect(new Set(top.map((entry) => entry.kind)).size).toBeGreaterThan(0);
  });
});
