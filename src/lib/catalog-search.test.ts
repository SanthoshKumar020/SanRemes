import { describe, expect, it } from "vitest";

import { READY_BOTS, matchesReadyBot } from "./ready-bots";
import { catalogEntry, catalogIndex, filterCatalog } from "./catalog-search";
import { suggestBots } from "./bot-suggest";
import { recommend } from "./recommend";
import { setLocale } from "./i18n";

const QUERIES = ["echo", "data engineer", "pipeline", "ETL", "PySpark", "plant", "spreadsheet", "writing", "blog post", "review my spending"];

describe("catalog-search", () => {
  it("finds exactly the bots the per-bot match finds, for every probe query", () => {
    for (const query of QUERIES) {
      expect(filterCatalog(query).map((bot) => bot.id)).toEqual(
        READY_BOTS.filter((bot) => matchesReadyBot(bot, query)).map((bot) => bot.id),
      );
    }
    expect(filterCatalog("")).toHaveLength(READY_BOTS.length);
  });

  it("shares one cached entry per bot, and rebuilds it when the language changes", () => {
    const first = catalogIndex();
    expect(catalogIndex()).toBe(first);
    const bot = READY_BOTS[0]!;
    expect(catalogEntry(bot)).toBe(catalogEntry(bot));
    try {
      setLocale("pt-br");
      expect(catalogIndex()).not.toBe(first);
      expect(catalogEntry(bot)).toBeDefined();
    } finally {
      setLocale("en");
    }
  });

  it("keeps filtering, suggesting and recommending the whole catalog fast on every keystroke", () => {
    // Baseline measured 2026-11-30 on this VM, per round of the four queries: filter 6.3ms,
    // suggest 13.5ms, recommend 1161ms (a term weight rescanned the catalog for every bot).
    // After the cached index and the once-per-term weights: 0.2ms, 11.3ms, 14.3ms. The limit
    // leaves wide headroom for slower machines while catching a return to the old shape.
    const queries = ["data engineer", "review my spending", "plan posts", "plant"];
    const start = performance.now();
    for (let round = 0; round < 10; round++) {
      for (const query of queries) {
        filterCatalog(query);
        suggestBots(query);
        recommend(query, []);
      }
    }
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
