import { describe, expect, it } from "vitest";
import { freefallEntryVisible, groupSettingsPages, isFirstRunHome, settingsGroupForPage } from "./progressive-disclosure";
import type { SettingsPageId } from "@/state/store";

describe("progressive disclosure", () => {
  it("treats only a non-power user with no message yet as first run", () => {
    expect(isFirstRunHome(false, false)).toBe(true);
    expect(isFirstRunHome(false, true)).toBe(false);
    expect(isFirstRunHome(true, false)).toBe(false);
  });

  it("hides the Freefall entry from new users but never an active session", () => {
    expect(freefallEntryVisible(false, false)).toBe(false);
    expect(freefallEntryVisible(false, true)).toBe(true);
    expect(freefallEntryVisible(true, false)).toBe(true);
  });

  it("groups every settings page under Basics, Company or Advanced", () => {
    const ids: SettingsPageId[] = [
      "general", "appearance", "ai-models", "team-defaults", "computers", "connected-apps",
      "voice-sound", "privacy-data", "features", "shortcuts", "advanced", "about",
    ];
    const grouped = groupSettingsPages(ids.map((id) => ({ id })));
    expect(grouped.map((entry) => entry.group)).toEqual(["basics", "company", "advanced"]);
    expect(grouped.flatMap((entry) => entry.pages.map((page) => page.id)).sort()).toEqual([...ids].sort());
    expect(settingsGroupForPage("connected-apps")).toBe("company");
    expect(settingsGroupForPage("advanced")).toBe("advanced");
    expect(settingsGroupForPage("general")).toBe("basics");
  });

  it("drops empty groups when a place shows fewer pages", () => {
    expect(groupSettingsPages([{ id: "general" as SettingsPageId }]).map((entry) => entry.group)).toEqual(["basics"]);
  });
});
