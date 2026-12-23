import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { AppSettingsSection } from "@/state/store";
import type { Switch } from "../SettingsPrimitives";

const fixture = vi.hoisted(() => ({
  section: "overview" as AppSettingsSection,
  power: false,
  admin: true as boolean | null,
  config: {} as Record<string, unknown>,
  setPowerMode: vi.fn(),
  dispatch: vi.fn(),
  switches: [] as Array<{ "aria-labelledby"?: string; "aria-label"?: string; "data-settings-power-switch"?: string; checked: boolean; onClick?: (event: never) => void }>,
}));
vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  api: vi.fn(() => new Promise(() => {})),
  useStore: () => ({ state: { appSettingsSection: fixture.section, appSettingsCloudLink: 0, instances: [], bots: [], config: fixture.config, activeView: "chat" }, dispatch: fixture.dispatch }),
}));
vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => fixture.power, setPowerMode: fixture.setPowerMode }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => fixture.admin }));
vi.mock("@/lib/analytics", () => ({ analyticsEnabled: () => false, setAnalyticsEnabled: vi.fn(), track: vi.fn() }));
vi.mock("../DesktopCapabilities", () => ({ useDesktopCapabilities: () => ({ capabilities: { host: { platform: "darwin" } } }), windowFramed: () => false }));
vi.mock("../SettingsPrimitives", async (importOriginal) => {
  const original = await importOriginal<typeof import("../SettingsPrimitives")>();
  return { ...original, Switch: (props: ComponentProps<typeof Switch>) => { fixture.switches.push(props as never); return createElement(original.Switch, props); } };
});

import { SettingsModal } from "../SettingsModal";
import { profileMenuItems } from "../SidebarProfileMenu";

const COMPANION = { state: () => new Promise(() => {}) };
const desktopHere = (extra: Record<string, unknown> = {}) => ({ ogb: { platform: "darwin", app: { version: "fixture", ownPage: true }, companion: COMPANION, environments: { state: () => new Promise(() => {}) }, ...extra } });

beforeEach(() => {
  vi.clearAllMocks();
  fixture.section = "overview";
  fixture.power = false;
  fixture.admin = true;
  fixture.config = {};
  fixture.switches = [];
  vi.stubGlobal("window", desktopHere());
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  vi.stubGlobal("location", { host: "studio.example.com" });
  setLocale("en");
});
afterEach(() => { vi.unstubAllGlobals(); setLocale("en"); });

const render = (section: AppSettingsSection = fixture.section) => { fixture.section = section; return renderToStaticMarkup(createElement(SettingsModal)); };
const navPages = (html: string) => [...html.matchAll(/data-settings-page="([a-z-]+)"/g)].map((match) => match[1]);
const ALL = ["general", "appearance", "voice-sound", "shortcuts", "about", "ai-models", "team-defaults", "connected-apps", "computers", "privacy-data", "features", "advanced"];
const DEFAULT_ELEVEN = ["general", "appearance", "voice-sound", "shortcuts", "about", "ai-models", "connected-apps", "computers", "privacy-data", "features", "advanced"];

describe("the Settings window", () => {
  it("opens with the twelve sections grouped Basics, Company, Advanced, headed by the place's name", () => {
    fixture.power = true;
    const html = render();
    expect(navPages(html)).toEqual(ALL);
    expect(html).toContain('data-settings-group="basics"');
    expect(html).toContain('data-settings-group="company"');
    expect(html).toContain('data-settings-group="advanced"');
    expect(html).toContain("This computer");
    expect(html).not.toContain("Your account");
    expect(html).not.toContain("This app");
    expect(html).toContain('aria-current="page"');
  });

  it("titles General with its name and a scope line, never For …", () => {
    const html = render("general");
    expect(html).toMatch(/<h2[^>]*>General<\/h2>/);
    expect(html).toContain("SanRemes on this device");
    expect(html).not.toMatch(/data-settings-scope[^>]*>[^<]*For /);
  });

  it("marks every row with its scope, so a default never reads as one bot's", () => {
    fixture.power = true;
    fixture.config = { rooms: {} };
    expect(render("general")).toContain("Global");
    const team = render("team-defaults");
    expect(team).toContain("For all bots");
    expect(team).toContain("For this bot");
    expect(team).toContain("For This computer");
  });

  it("says which place a place section changes, and that app sections stay on this device", () => {
    expect(render("computers")).toContain("This computer");
    expect(render("general")).toContain("SanRemes on this device");
    expect(render("appearance")).toContain("SanRemes on this device");
  });

  const SIMPLE_PEOPLE: Array<[string, () => void]> = [
    ["a person with only this computer", () => vi.stubGlobal("window", desktopHere({ cloudAccount: { state: () => new Promise(() => {}), onState: () => () => {} } }))],
    ["This computer's rail, with My Cloud", () => vi.stubGlobal("window", desktopHere({ cloudAccount: { state: () => new Promise(() => {}), onState: () => () => {} }, workspaces: { state: () => new Promise(() => {}), places: () => new Promise(() => {}) } }))],
    ["My Cloud's rail in the desktop window", () => { vi.stubGlobal("window", { ogb: { platform: "darwin", cloudPlan: { state: () => new Promise(() => {}) }, workspaces: { state: () => new Promise(() => {}), places: () => new Promise(() => {}) } } }); fixture.config = { cloudHome: true }; }],
    ["My Cloud in a browser", () => { vi.stubGlobal("window", {}); fixture.config = { cloudHome: true }; }],
  ];
  it.each(SIMPLE_PEOPLE)("shows Default's eleven sections for %s", (_who, set) => {
    set();
    fixture.power = false;
    expect(navPages(render("overview"))).toEqual(DEFAULT_ELEVEN);
    fixture.power = true;
    expect(navPages(render("overview"))).toContain("team-defaults");
  });

  it("keeps the rows a Simple person needs: language and notifications on General", () => {
    fixture.power = false;
    const general = render("general");
    expect(general).toContain('data-settings-block="typing"');
    expect(general).toContain("Language");
    expect(render("about")).toContain("Updates, language, notifications and help.");
    fixture.power = true;
    expect(render("general")).toContain('data-settings-block="typing"');
  });

  it("opens General in Simple with no Advanced mark, and an old Activity link on Privacy & data", () => {
    fixture.power = false;
    const general = render("general");
    expect(general).toMatch(/data-settings-page-open="general"/);
    expect(general).not.toContain("Advanced setting");
    expect(general).not.toContain("data-settings-advanced=");
    expect(render("activity")).toMatch(/data-settings-page-open="privacy-data"/);
    expect(render("appearance")).not.toContain("Advanced setting");
    expect(fixture.setPowerMode).not.toHaveBeenCalled();
  });

  const order = (html: string, marks: string[]) => marks.map((mark) => html.indexOf(mark));
  const ascending = (places: number[]) => places.every((at, index) => at >= 0 && (index === 0 || at > places[index - 1]!));
  describe.each([["Simple", false], ["Advanced", true]] as const)("Import & export in %s", (_mode, power) => {
    beforeEach(() => { fixture.power = power; });

    it("is in the menu and holds Bring things in, then Take things out, in the owner's order", () => {
      const html = render("privacy-data");
      expect(html).toMatch(/data-settings-page="privacy-data"[^>]*>[\s\S]*?Privacy &amp; data/);
      expect(html).toMatch(/<h2[^>]*>Privacy &amp; data<\/h2>/);
      expect(ascending(order(html, ['data-settings-block="bring-in"', 'data-import-section="grok"', "Move from Grok Bot", 'data-import-section="apps"',
        "From your AI apps", "Import backup", 'data-settings-block="take-out"', "Export full backup"]))).toBe(true);
      expect(html).not.toContain("Bring in a bot from another app");
    });

    it("draws the Grok Bot mark in the row's leading slot, and opens nothing until Start is pressed", () => {
      const html = render("privacy-data");
      const row = html.slice(html.indexOf('data-import-section="grok"'), html.indexOf('data-import-section="apps"'));
      expect(row).toMatch(/data-settings-slot=""[^>]*>\s*<span aria-hidden="true"[^>]*>\s*<svg[^>]*viewBox="0 0 70 70"/);
      expect(row).toContain("fill-[var(--color-ink)]");
      expect(row).toMatch(/data-grok-move-open[^>]*aria-expanded="false"|aria-expanded="false"[^>]*data-grok-move-open/);
      expect(row).not.toContain("data-grok-move=");
    });

    it("opens from the helper's link and an old backups link", () => {
      expect(render("import")).toMatch(/data-settings-page-open="privacy-data"/);
      expect(render("backups")).toMatch(/data-settings-page-open="privacy-data"/);
    });

    it("shows on My Cloud in a browser, to a team's admin, and not at all to a team's member", () => {
      vi.stubGlobal("window", {});
      fixture.config = { cloudHome: true };
      expect(render("privacy-data")).toContain("Move from Grok Bot");
      fixture.config = { cloudHome: true, team: { name: "Acme" } };
      expect(navPages(render("overview"))).toContain("privacy-data");
      expect(render("privacy-data")).toContain("Move from Grok Bot");
      fixture.admin = false;
      const member = render("import");
      expect(member).toMatch(/data-settings-page-open="privacy-data"/);
      expect(member).not.toContain("Move from Grok Bot");
      expect(member).not.toContain("data-backup-export");
    });

    it("leaves no import, export or backup row on General", () => {
      const html = render("general");
      for (const gone of ["data-backup-export", "data-backup-import", "data-import-section", "Your data"]) expect(html, gone).not.toContain(gone);
    });
  });

  it("adds rows in Power mode on the pages Default also shows", () => {
    fixture.power = false;
    const simple = render("appearance");
    fixture.power = true;
    const power = render("appearance");
    expect(simple).not.toContain("Chat width");
    expect(power).toContain("Chat width");
    expect(simple).toContain("Light or dark");
    expect(simple).toContain("Browse themes");
  });

  it("keeps the Power mode switch in Features, and flips it from there", () => {
    expect(render("general")).not.toContain('data-settings-power-switch=""');
    expect(render("features")).toContain('data-settings-power-switch=""');
    const toggle = fixture.switches.find((props) => props["data-settings-power-switch"] === "")!;
    toggle.onClick!({} as never);
    expect(fixture.setPowerMode).toHaveBeenCalledWith(true);
  });

  it("opens an old phone link on Computers, under its title", () => {
    vi.stubGlobal("ogb", desktopHere().ogb);
    const html = render("phone");
    expect(html).toMatch(/data-settings-page-open="computers"/);
    expect(html).toMatch(/<h2[^>]*>Computers<\/h2>/);
  });

  it("on My Cloud's page in the window: Computers keeps its name, and General rows it can't reach say so", () => {
    vi.stubGlobal("window", { ogb: { platform: "darwin", workspaces: { state: () => new Promise(() => {}), places: () => new Promise(() => {}) } } });
    fixture.config = { cloudHome: true };
    const phone = render("phone");
    expect(phone).toMatch(/<h2[^>]*>Computers<\/h2>/);
    expect(phone).not.toContain("This server");
    expect(phone).toContain("My Cloud");
    expect(render("general")).toContain("Always on");
    fixture.power = true;
    const general = render("general");
    expect(general).toContain("Open at login");
    expect(general).toContain('data-settings-inert=""');
  });

  it("decides General's rows and the account's place from one home: a Cloud page that is the app's home has them live", () => {
    fixture.power = true;
    fixture.config = { cloudHome: true };
    const cloudPage = (home: boolean) => vi.stubGlobal("window", { ogb: { platform: "darwin", workspaces: { state: () => new Promise(() => {}), places: () => new Promise(() => {}) },
      rail: { openComputer: () => Promise.resolve() },
      ...(home ? { home: {}, openAtLogin: { state: () => new Promise(() => {}), set: () => new Promise(() => {}) }, exportDiagnostics: () => Promise.resolve() } : {}) } });
    cloudPage(false);
    expect(render("general")).toContain('data-settings-inert=""');
    expect(render("advanced")).toMatch(/Logs and diagnostics[\s\S]*data-settings-reason/);
    cloudPage(true);
    expect(render("general")).not.toContain('data-settings-inert=""');
    expect(render("general")).not.toContain("On This computer");
  });

  it("in a browser: General is scoped to this browser, with no startup or window rows", () => {
    vi.stubGlobal("window", {});
    fixture.power = true;
    fixture.config = { cloudHome: true };
    const general = render("general");
    expect(general).toContain("Saved in this browser");
    expect(general).not.toContain("Open at login");
    expect(render("appearance")).not.toContain("Window frame");
  });

  it("offers a team's member no AI & models section (an old link lands on General and says so), and shows Team Defaults to admins only", () => {
    vi.stubGlobal("window", {});
    fixture.config = { cloudHome: true, team: { name: "Acme" } };
    fixture.admin = false;
    expect(render("ai")).toContain("AI &amp; models isn&#x27;t on Acme.");
    expect(navPages(render("overview"))).not.toContain("ai-models");
    expect(navPages(render("overview"))).not.toContain("team-defaults");
    fixture.admin = true;
    expect(navPages(render("overview"))).toContain("team-defaults");
    expect(navPages(render("overview"))).toContain("ai-models");
  });

  it("opens an old page's link on its new page", () => {
    expect(render("decisionModel")).toMatch(/data-settings-page-open="ai-models"/);
    expect(render("companion")).toMatch(/data-settings-page-open="computers"/);
    expect(render("logins")).toMatch(/data-settings-page-open="privacy-data"/);
  });

  it("uses one switch and one button family: the window draws every row in the Settings look", () => {
    expect(render("appearance")).toContain('data-settings-look="simple"');
  });
});

describe("the outer menu", () => {
  const items = (simple: boolean) => profileMenuItems({
    update: null,
    header: { name: "Ada Lovelace", line: "Not signed in", avatar: null, onOpen: () => {} },
    plan: { key: "plan", label: "Plan & billing", onSelect: () => {} },
    ...(simple ? { simple: { tools: [{ key: "automations", label: "Automations", onSelect: () => {} }] } } : {}),
    onSettings: () => {}, onShortcuts: () => {}, onAbout: () => {}, onHelp: () => {}, onFeedback: () => {},
  }).map((item) => item.key);

  it("puts your account first, then Settings, in both modes", () => {
    expect(items(false)).toEqual(["account", "settings", "plan", "support"]);
    expect(items(true)).toEqual(["account", "settings", "automations", "plan", "support"]);
  });

  it("keeps Plan & billing in Settings' group in Advanced, with no divider between them", () => {
    const rows = profileMenuItems({
      update: null,
      header: { name: "Ada Lovelace", line: "Not signed in", avatar: null, onOpen: () => {} },
      plan: { key: "plan", label: "Plan & billing", onSelect: () => {} },
      onSettings: () => {}, onShortcuts: () => {}, onAbout: () => {}, onHelp: () => {}, onFeedback: () => {},
    });
    expect(rows.find((item) => item.key === "plan")?.separatorBefore).toBeFalsy();
    expect(rows.find((item) => item.key === "support")?.separatorBefore).toBe(true);
  });
});

describe("Settings → Features", () => {
  const featureSwitches = () => Object.fromEntries(fixture.switches.map((props) => [(props as { "data-feature-switch"?: string })["data-feature-switch"], props.checked]).filter(([name]) => name));

  it("is in Default's list, with Skill Burger on and thread tabs and the room feed off by default", () => {
    fixture.config = { features: { skillBurger: true, threadTabs: false, roomFeed: false } };
    const html = render("features");
    expect(navPages(html)).toContain("features");
    expect(html).toContain("Skill Burger");
    expect(html).toContain("Save a bot&#x27;s run as steps you can run again");
    expect(html).not.toContain("Saved in");
    expect(featureSwitches()).toEqual({ skillBurger: true, threadTabs: false, roomFeed: false });
  });

  it("saves Skill Burger off in the place's config.json", async () => {
    const { api } = await import("@/state/store");
    fixture.config = { features: { skillBurger: true, threadTabs: false } };
    render("features");
    fixture.switches.find((props) => (props as { "data-feature-switch"?: string })["data-feature-switch"] === "skillBurger")!.onClick!({} as never);
    expect(api).toHaveBeenCalledWith("/api/config", { method: "PATCH", body: JSON.stringify({ features: { skillBurger: false } }) });
  });

  it("shows the Board switch only where the server reports it (a Team Cloud)", () => {
    fixture.config = { cloudHome: true, team: { name: "Acme" }, features: { skillBurger: true, threadTabs: false, teamBoard: false } };
    expect(render("features")).toContain("Board");
    expect(featureSwitches()).toEqual({ skillBurger: true, threadTabs: false, teamBoard: false });
  });

  it("shows no switch its server doesn't know, and isn't offered to a team's member", () => {
    fixture.config = {};
    render("features");
    expect(featureSwitches()).toEqual({});
    fixture.config = { cloudHome: true, team: { name: "Acme" }, features: { skillBurger: true, threadTabs: false } };
    fixture.admin = false;
    expect(navPages(render("overview"))).not.toContain("features");
  });
});
