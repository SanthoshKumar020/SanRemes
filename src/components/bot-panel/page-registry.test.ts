import { describe, expect, it } from "vitest";

import en from "@/locales/en.json";
import { BOT_SECTIONS } from "../bot-settings/sections";
import { isSimplePage, PAGE_IDS, PAGES, PANEL_TABS, sectionTarget, SIMPLE_PAGES, TAB_INTRO, TAB_LABEL } from "./page-registry";

describe("the bot panel's page registry", () => {
  it("has eight tabs: Chat, Instructions, Model, Tools, Computer, Voice, Memory, More settings", () => {
    expect(PANEL_TABS).toEqual(["chat", "instructions", "model", "tools", "computer", "voice", "memory", "advanced"]);
  });

  it("lands every settings section on a tab, and on a Simple page that lives on that tab", () => {
    for (const { id } of BOT_SECTIONS) {
      const target = sectionTarget(id);
      expect(PANEL_TABS).toContain(target.tab);
      if (target.page) {
        expect(isSimplePage(target.page), id).toBe(true);
        expect(PAGES[target.page].home, id).toBe(target.tab);
      }
    }
  });

  it.each([
    ["overview", { tab: "chat" }], ["identity", { tab: "chat" }],
    ["soul", { tab: "instructions" }],
    ["skills", { tab: "tools" }], ["memory", { tab: "memory" }], ["routines", { tab: "advanced" }],
    ["access", { tab: "computer" }], ["model", { tab: "model", anchor: "model" }], ["permissions", { tab: "advanced", anchor: "approval" }],
    ["voice", { tab: "voice" }], ["visibility", { tab: "advanced", anchor: "visibility" }], ["history", { tab: "advanced", anchor: "history" }], ["usage", { tab: "advanced", anchor: "usage" }], ["slack", { tab: "advanced" }],
  ] as const)("sends a %s link to %o", (section, target) => {
    expect(sectionTarget(section)).toEqual(target);
  });

  it("draws the Simple pages on their tabs: apps and skills on Tools, memory on Memory, folder and browser on Computer", () => {
    expect(SIMPLE_PAGES).toEqual(["apps", "routines", "visibility", "memory", "skills", "folder", "browser", "where"]);
    const home = Object.fromEntries(SIMPLE_PAGES.map((page) => [page, PAGES[page].home]));
    expect(home).toEqual({
      apps: "tools", routines: "chat", visibility: "advanced",
      memory: "memory", skills: "tools", folder: "computer",
      browser: "computer", where: "computer",
    });
    expect(isSimplePage("mcp")).toBe(false);
  });

  it("names every page, its intro and every tab in English copy", () => {
    const keys = en as Record<string, string>;
    for (const id of PAGE_IDS) {
      expect(keys[PAGES[id].title], id).toBeTruthy();
      if (PAGES[id].intro) expect(keys[PAGES[id].intro], id).toBeTruthy();
    }
    for (const tab of PANEL_TABS) expect(keys[TAB_LABEL[tab]]).toBeTruthy();
    expect(PANEL_TABS.map((tab) => keys[TAB_LABEL[tab]])).toEqual(["Chat", "Instructions", "Model", "Tools", "Computer", "Voice", "Memory", "More settings"]);
  });

  it("gives every tab one plain first line, saying what the tab is for", () => {
    const keys = en as Record<string, string>;
    const intros = PANEL_TABS.map((tab) => keys[TAB_INTRO[tab]]);
    for (const intro of intros) {
      expect(intro, intro).toBeTruthy();
      expect(intro).not.toMatch(/engine|Advanced|MCP/i);
    }
    expect(new Set(intros).size).toBe(PANEL_TABS.length);
  });
});
