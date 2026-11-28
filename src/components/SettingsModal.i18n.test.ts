// The trap is module scope: the page list is built once at import time, so it holds keys, and a label resolved there
// would keep the boot language.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { en, locales } from "@/locales";
import { StoreProvider } from "@/state/store";

// No DOM here: the screen only asks whether the desktop bridge is there, so an empty window answers as a browser tab
// does.
beforeAll(() => {
  (globalThis as { window?: unknown }).window ??= {};
  // The skin picker reads the attribute main.tsx stamps before first paint.
  (globalThis as { document?: unknown }).document ??= { documentElement: { dataset: {} } };
});

// Analytics (mocked below) boots PostHog on import, which wants a real browser.
vi.mock("@/lib/interface-mode", () => ({ useAdvancedMode: () => true, setAdvancedMode: () => {} }));
vi.mock("@/lib/analytics", () => ({
  analyticsEnabled: () => false,
  setAnalyticsEnabled: () => {},
}));

async function renderSettings(): Promise<string> {
  const { SettingsModal } = await import("./SettingsModal");
  return renderToStaticMarkup(createElement(StoreProvider, null, createElement(SettingsModal)));
}

afterEach(() => {
  setLocale("en");
});

describe("Settings in another language", () => {
  // The nav's labels, in the language the picker selected: three predate the restructure and are translated, the nine
  // new sections fall back to English until they are translated.
  const NAV = ["settings.section.general", "settings.section.appearance", "settings.page.features"] as const;
  const NAV_FALLBACK = ["settings.section.aiModels", "settings.section.teamDefaults", "settings.section.computers",
    "settings.section.connectedApps", "settings.section.voiceSound", "settings.section.privacyData",
    "settings.section.shortcuts", "settings.section.advanced", "settings.section.about"] as const;

  it("renders in the language the picker selected, and re-renders in the next one", async () => {
    for (const locale of ["pt-br", "ja"] as const) {
      setLocale(locale);
      const html = await renderSettings();
      for (const key of NAV) {
        expect(locales[locale][key], `${locale} ${key}`).toBeTruthy();
        expect(html, `${locale} ${key}`).toContain(locales[locale][key]!.replaceAll("&", "&amp;"));
      }
      for (const key of NAV_FALLBACK) expect(html, `${locale} ${key}`).toContain(en[key].replaceAll("&", "&amp;"));
    }
    expect(await renderSettings()).not.toContain(locales["pt-br"]["settings.section.general"]!);
  });

  it("stays English when no language is picked", async () => {
    setLocale("en");
    const html = await renderSettings();
    for (const key of [...NAV, ...NAV_FALLBACK]) expect(html, key).toContain(en[key].replaceAll("&", "&amp;"));
  });

  it("has no page picker of its own: the nav is the list, and the dialog keeps its name", async () => {
    const html = await renderSettings();
    const nav = html.match(/<nav[^>]*aria-label="Settings"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(nav, "the nav lists pages; it picks none").not.toContain("<select");
    expect(html).toMatch(/<nav[^>]*aria-label="Settings"/);
    expect(html).toContain('id="app-settings-title" class="sr-only"');
  });
});
