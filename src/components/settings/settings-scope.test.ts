import { describe, expect, it } from "vitest";
import { hitScope, pageScope, scopeLabelKey, scopeLabelParams } from "./settings-scope";
import { SETTINGS_INDEX, type SettingsPageId } from "./settings-index";

const GLOBAL: SettingsPageId[] = ["general", "appearance", "voice-sound", "shortcuts", "advanced", "about"];
const PLACE: SettingsPageId[] = ["ai-models", "computers", "connected-apps", "privacy-data", "features"];

describe("a setting's scope", () => {
  it("is For all bots on Team Defaults, For this place on place pages, and Global elsewhere", () => {
    expect(pageScope("team-defaults")).toEqual({ kind: "all-bots" });
    for (const page of PLACE) expect(pageScope(page)).toEqual({ kind: "place" });
    for (const page of GLOBAL) expect(pageScope(page)).toEqual({ kind: "global" });
  });

  it("follows the hit's page, and a bot's own settings are always per-bot", () => {
    const entry = (id: string) => SETTINGS_INDEX.find((row) => row.id === id)!;
    expect(hitScope(entry("bot-settings"))).toEqual({ kind: "bot" });
    expect(hitScope(entry("about-you"))).toEqual({ kind: "all-bots" });
    expect(hitScope(entry("providers"))).toEqual({ kind: "place" });
    expect(hitScope(entry("language"))).toEqual({ kind: "global" });
  });

  it("names the scope in words, with the bot's name on a per-bot row", () => {
    expect(scopeLabelKey({ kind: "global" })).toBe("settings.scope.rowGlobal");
    expect(scopeLabelKey({ kind: "place" })).toBe("settings.scope.rowPlace");
    expect(scopeLabelKey({ kind: "all-bots" })).toBe("settings.scope.rowAllBots");
    expect(scopeLabelKey({ kind: "bot" })).toBe("settings.scope.rowBot");
    expect(scopeLabelKey({ kind: "bot", botName: "Ada" })).toBe("settings.scope.rowBotNamed");
    expect(scopeLabelParams({ kind: "place" }, "My Cloud")).toEqual({ place: "My Cloud" });
    expect(scopeLabelParams({ kind: "bot", botName: "Ada" }, "My Cloud")).toEqual({ bot: "Ada" });
    expect(scopeLabelParams({ kind: "bot" }, "My Cloud")).toBeUndefined();
    expect(scopeLabelParams({ kind: "global" }, "My Cloud")).toBeUndefined();
    expect(scopeLabelParams({ kind: "all-bots" }, "My Cloud")).toBeUndefined();
  });
});
