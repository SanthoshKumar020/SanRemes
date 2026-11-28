import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { AppSettingsSection } from "@/state/store";

const fixture = vi.hoisted(() => ({
  section: "shortcuts" as AppSettingsSection,
  config: {} as Record<string, unknown>,
  dispatch: vi.fn(),
}));
vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  api: vi.fn(() => new Promise(() => {})),
  useStore: () => ({ state: { appSettingsSection: fixture.section, appSettingsCloudLink: 0, instances: [], bots: [], config: fixture.config, activeView: "chat" }, dispatch: fixture.dispatch }),
}));
vi.mock("@/lib/interface-mode", () => ({ useAdvancedMode: () => true, setAdvancedMode: vi.fn() }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/analytics", () => ({ analyticsEnabled: () => false, setAnalyticsEnabled: vi.fn(), track: vi.fn() }));
vi.mock("../DesktopCapabilities", () => ({ useDesktopCapabilities: () => ({ capabilities: { host: { platform: "darwin" } } }), windowFramed: () => false }));

import { SettingsModal } from "../SettingsModal";

const desktopHere = () => ({ ogb: { platform: "darwin", app: { version: "fixture", ownPage: true }, companion: { state: () => new Promise(() => {}) }, environments: { state: () => new Promise(() => {}) } } });

beforeEach(() => {
  vi.clearAllMocks();
  fixture.config = {};
  vi.stubGlobal("window", desktopHere());
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  vi.stubGlobal("location", { host: "studio.example.com" });
  setLocale("en");
});
afterEach(() => { vi.unstubAllGlobals(); setLocale("en"); });

const render = (section: AppSettingsSection) => { fixture.section = section; return renderToStaticMarkup(createElement(SettingsModal)); };

describe("Settings → Keyboard shortcuts", () => {
  it("lists every shortcut with its keys, searchable, and says plainly that rebind isn't there yet", () => {
    const html = render("shortcuts");
    expect(html).toMatch(/<h2[^>]*>Keyboard shortcuts<\/h2>/);
    expect(html).toContain("Search shortcuts…");
    expect(html).toContain("Start a new thread with the selected bot");
    expect(html).toContain("Open command palette");
    expect(html).toContain("Navigation");
    expect(html).toContain("<kbd");
    expect(html).toContain("Not available yet");
    expect(html).toContain("when not typing to open");
  });
});

describe("Settings → About", () => {
  it("shows the version, the tagline and the links, with a way back to Shortcuts", () => {
    const html = render("about");
    expect(html).toMatch(/<h2[^>]*>About<\/h2>/);
    expect(html).toContain("fixture");
    expect(html).toContain("A desktop home for your agents");
    expect(html).toContain("GitHub");
    expect(html).toContain("Docs");
    expect(html).toContain("Keyboard shortcuts");
  });
});
