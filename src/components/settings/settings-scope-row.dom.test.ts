// @vitest-environment happy-dom
// Every row in Settings carries its scope beside its title: the page's, its group's, or its own.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { SettingRow, SettingsGroup, SettingsLinkRow, SettingsLook } from "../SettingsPrimitives";
import { PageScopeContext, pageScope } from "./settings-scope";
import type { SettingsPageId } from "./settings-index";

const render = (page: SettingsPageId, node: React.ReactNode) => renderToStaticMarkup(
  createElement(PageScopeContext.Provider, { value: { scope: pageScope(page), placeName: "This computer" }, children: createElement(SettingsLook.Provider, { value: true, children: node }) }));

const row = (title: string, scope?: { kind: "bot"; botName?: string }) =>
  createElement(SettingRow, { title, ...(scope ? { scope } : {}), children: null });

beforeEach(() => setLocale("en"));

describe("a setting row's scope tag", () => {
  it("says Global on an app page, For all bots on Team Defaults, and For this place on a place page", () => {
    expect(render("general", row("Language"))).toContain('data-row-scope="global">');
    expect(render("general", row("Language"))).toContain("Global");
    expect(render("team-defaults", row("About you"))).toContain("For all bots");
    expect(render("computers", row("Devices"))).toContain("For This computer");
  });

  it("names the bot on a per-bot row, and says For this bot with none selected", () => {
    const named = render("team-defaults", createElement(SettingsLinkRow, {
      title: "A bot's own settings", value: "Ada", scope: { kind: "bot", botName: "Ada" }, onClick: () => {},
    }));
    expect(named).toContain("For Ada");
    expect(named).toContain('data-row-scope="bot"');
    expect(render("team-defaults", row("A bot's own settings", { kind: "bot" }))).toContain("For this bot");
  });

  it("lets a group override its page, and shows nothing outside Settings", () => {
    const grouped = render("general", createElement(SettingsGroup, {
      block: "members", scope: { kind: "place" }, children: row("Members"),
    }));
    expect(grouped).toContain("For This computer");
    expect(grouped).not.toContain("Global");
    const outside = renderToStaticMarkup(createElement(SettingsLook.Provider, { value: true, children: row("Language") }));
    expect(outside).not.toContain("data-row-scope");
  });
});
