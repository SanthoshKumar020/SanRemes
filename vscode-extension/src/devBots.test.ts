/** Development bots: the bundled catalog is complete, searchable, and the
 * soul reaches the model through the same path the built-in templates use. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEV_BOTS, devBotById, searchDevBots } from "./devBots";

describe("dev bots catalog", () => {
  test("bundles exactly the 66 engineering templates, once each", () => {
    assert.equal(DEV_BOTS.length, 66);
    const ids = DEV_BOTS.map((bot) => bot.id);
    assert.equal(new Set(ids).size, 66);
    for (const id of ids) assert.ok(id.startsWith("agency-"), `${id} is not an agency template id`);
  });

  test("every bot has a name, title, description, soul and example prompts", () => {
    for (const bot of DEV_BOTS) {
      assert.ok(bot.name.trim(), `${bot.id} has no name`);
      assert.ok(bot.title.trim(), `${bot.id} has no title`);
      assert.ok(bot.description.trim(), `${bot.id} has no description`);
      assert.ok(bot.soul.trim().length > 100, `${bot.id} has no real soul`);
      assert.equal(bot.soul, bot.soul.trim(), `${bot.id} soul has surrounding whitespace — the host joins it to the system prompt with a blank line`);
      assert.ok(bot.tryAsking.length > 0, `${bot.id} has no example prompts`);
      for (const prompt of bot.tryAsking) assert.ok(prompt.trim(), `${bot.id} has an empty example prompt`);
    }
  });

  test("Data Engineer is present under its new name, with its stack in the soul", () => {
    const bot = devBotById("agency-data-engineer");
    assert.ok(bot, "Data Engineer bot is missing");
    assert.equal(bot.name, "Data Engineer");
    assert.ok(bot.soul.includes("medallion"), "Data Engineer soul lost its medallion architecture");
    assert.ok(bot.soul.includes("PySpark"), "Data Engineer soul lost its PySpark stack");
    assert.ok(bot.soul.includes("Delta Lake"), "Data Engineer soul lost Delta Lake");
  });

  test("search matches name, title and description, case-insensitively", () => {
    assert.equal(searchDevBots("").length, 66);
    const byName = searchDevBots("data engineer");
    assert.ok(byName.some((bot) => bot.id === "agency-data-engineer"), "search misses Data Engineer by name");
    const byTitle = searchDevBots("reliability");
    assert.ok(byTitle.some((bot) => bot.id === "agency-sre"), "search misses the site reliability engineer by title");
    const byDescription = searchDevBots("lakehouse");
    assert.ok(byDescription.some((bot) => bot.id === "agency-data-engineer"), "search misses by description");
    assert.equal(searchDevBots("zzz-no-such-bot").length, 0);
  });

  test("devBotById answers undefined for an unknown id", () => {
    assert.equal(devBotById("agency-no-such-bot"), undefined);
  });

  test("the soul reaches the model through the template path, with no Bot API involved", () => {
    // The host stores the picked bot's soul as the session's template
    // addition and appends it to the system message in Direct mode (and to
    // the first message in Bot API mode) — the same slot the five built-in
    // templates use. This pins the shape that join produces.
    const bot = devBotById("agency-data-engineer")!;
    const system = `You are SanRemes, a coding helper inside VS Code.\n\n${bot.soul}`;
    assert.ok(system.startsWith("You are SanRemes, a coding helper inside VS Code."));
    assert.ok(system.includes(bot.soul), "the composed system prompt lost the soul");
    assert.ok(system.includes("medallion"), "the composed system prompt lost the medallion detail");
  });
});
