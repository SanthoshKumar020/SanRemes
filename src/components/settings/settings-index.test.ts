import { beforeEach, describe, expect, it } from "vitest";
import { setLocale, t } from "@/lib/i18n";
import { en } from "@/locales";
import type { AppSettingsSection } from "@/state/store";
import {
  POWER_PAGES, LEGACY_SETTINGS, SETTINGS_INDEX, SETTINGS_PAGES, fullContext, needsPower, resolveSettingsTarget, searchSettings, visiblePages,
  type SettingsContext,
} from "./settings-index";

beforeEach(() => setLocale("en"));

const ids = (ctx: SettingsContext) => visiblePages(ctx).map((page) => page.id);
const ALL = ["general", "appearance", "ai-models", "team-defaults", "computers", "connected-apps", "voice-sound", "privacy-data", "features", "shortcuts", "advanced", "about"];
const DEFAULT_ELEVEN = ["general", "appearance", "ai-models", "computers", "connected-apps", "voice-sound", "privacy-data", "features", "shortcuts", "advanced", "about"];
const find = (query: string, ctx: SettingsContext = fullContext()) => searchSettings(query, ctx, (entry) => t(entry.labelKey), (page) => t(page.labelKey));
const first = (query: string, ctx?: SettingsContext) => find(query, ctx)[0]?.entry;

const PEOPLE = {
  "local only": fullContext(),
  "This computer, with My Cloud": fullContext({ places: true }),
  "My Cloud's page in the desktop window": fullContext({ here: false, cloud: true, places: true }),
  "My Cloud in a browser (owner)": fullContext({ desktop: false, here: false, cloud: true, environments: false }),
  "a team member": fullContext({ desktop: false, here: false, cloud: true, team: true, admin: false, environments: false }),
  "a team admin": fullContext({ desktop: false, here: false, cloud: true, team: true, admin: true, environments: false }),
};

describe("the pages", () => {
  it("lists the twelve sections in one fixed order", () => {
    expect(ids(fullContext())).toEqual(ALL);
  });

  it.each(Object.entries(PEOPLE))("keeps the same sections, in the same order, for %s", (who, ctx) => {
    // A team's member is offered none of the installation's admin sections (AI & models, Features).
    const expected = who === "a team member" ? ALL.filter((id) => !["ai-models", "features"].includes(id)) : ALL;
    expect(ids(ctx)).toEqual(expected);
  });

  it.each(["local only", "This computer, with My Cloud", "My Cloud's page in the desktop window", "My Cloud in a browser (owner)"] as const)(
    "shows Default's eleven sections for %s", (who) => {
      expect(ids({ ...PEOPLE[who], power: false })).toEqual(DEFAULT_ELEVEN);
    });

  it("shows a team admin all twelve sections in Default, and a team member nine", () => {
    expect(ids({ ...PEOPLE["a team admin"], power: false })).toEqual(ALL);
    expect(ids({ ...PEOPLE["a team member"], power: false })).toEqual(
      ["general", "appearance", "computers", "connected-apps", "voice-sound", "privacy-data", "shortcuts", "advanced", "about"]);
  });

  it("has no Power-only section: Default leaves out only Team Defaults, and it comes back in place", () => {
    expect(POWER_PAGES).toEqual([]);
    const simple = ids(fullContext({ power: false }));
    expect(simple).toEqual(DEFAULT_ELEVEN);
    expect(ids(fullContext()).filter((id) => simple.includes(id))).toEqual(simple);
  });

  it("marks a Power row for a link, a notice or a search hit that asks for one from Default", () => {
    const simple = fullContext({ power: false });
    expect(resolveSettingsTarget("general", simple)).toEqual({ page: "general" });
    expect(resolveSettingsTarget("activity", { ...simple, desktop: false })).toEqual({ page: "privacy-data", anchor: "activity", power: true });
    expect(resolveSettingsTarget("backups", simple)).toEqual({ page: "privacy-data", anchor: "take-out" });
    expect(resolveSettingsTarget("import", simple)).toEqual({ page: "privacy-data", anchor: "bring-in" });
    expect(resolveSettingsTarget("decisionModel", simple)).toEqual({ page: "ai-models", anchor: "routing", power: true });
    expect(resolveSettingsTarget("phone", simple)).toEqual({ page: "computers" });
    expect(needsPower({ page: "general" }, fullContext())).toBe(false);
  });

  it.each(Object.keys(LEGACY_SETTINGS) as AppSettingsSection[])("lands old link %s on a real page in Default too", (id) => {
    for (const ctx of Object.values(PEOPLE)) {
      const simple = { ...ctx, power: false };
      const target = resolveSettingsTarget(id, simple);
      expect(SETTINGS_PAGES.find((page) => page.id === target.page)?.when({ ...simple, power: Boolean(target.power) })).toBe(true);
    }
  });

  it("finds every Power-only row from Default, marked Power mode; Default's own rows need no mark", () => {
    const simple = fullContext({ power: false });
    for (const query of ["parallel threads", "effort", "send", "storage"]) {
      const hit = find(query, simple)[0];
      expect(hit, query).toBeDefined();
      expect(hit!.power, query).toBe(true);
    }
    for (const query of ["notifications"]) {
      const hit = find(query, simple)[0];
      expect(hit, query).toBeDefined();
      expect(hit!.power, query).toBeUndefined();
    }
    expect(find("spending", simple)[0]).toMatchObject({ entry: { page: "ai-models" } });
    expect(find("spending", simple)[0]?.power).toBeUndefined();
    expect(find("language", simple)[0]?.entry.page).toBe("general");
    expect(find("backups", simple)[0]).toMatchObject({ entry: { page: "privacy-data" }, power: undefined });
  });

  it("finds your other computers without Power mode, on this computer only", () => {
    for (const power of [false, true]) {
      const hit = find("another computer", fullContext({ power })).find((found) => found.entry.id === "your-computers");
      expect(hit, "another computer").toMatchObject({ entry: { page: "computers", anchor: "your-computers" }, elsewhere: false });
      expect(hit!.power, "another computer").toBeUndefined();
      expect(find("laptop", fullContext({ power }))[0]).toMatchObject({ entry: { page: "computers" }, elsewhere: false });
    }
    // The private network's own words are gone: nothing answers for them any more.
    for (const query of ["other computers", "tailscale", "your other", "wifi"]) {
      expect(find(query, fullContext({ power: false })), query).toEqual([]);
    }
    const cloud = find("another computer", fullContext({ desktop: false, here: false, cloud: true, environments: false }));
    expect(cloud.filter((found) => found.entry.id === "your-computers")).toEqual([]);
  });

  it("names Computers the same on every place: there is no Phone & devices or This server page", () => {
    for (const ctx of Object.values(PEOPLE)) {
      if (ctx.client) continue;
      expect(visiblePages(ctx).find((page) => page.id === "computers")?.labelKey).toBe("settings.section.computers");
      expect(visiblePages(ctx).map((page) => page.labelKey)).not.toContain("settings.section.phoneDevices");
    }
    expect(JSON.stringify(SETTINGS_PAGES)).not.toContain("thisServer");
  });

  it("shows Team Defaults to a team's admin in Default, and not to a team's member", () => {
    expect(ids({ ...PEOPLE["a team admin"], power: false })).toContain("team-defaults");
    expect(ids({ ...PEOPLE["a team member"], power: false })).not.toContain("team-defaults");
    expect(ids(fullContext({ desktop: false, here: false, admin: true }))).toContain("team-defaults");
    expect(ids(PEOPLE["My Cloud's page in the desktop window"])).toContain("team-defaults");
  });

  it("offers a team's member none of the installation's admin sections, and a team's admin all of them", () => {
    for (const page of ["ai-models", "features"] as const) {
      expect(ids(PEOPLE["a team member"])).not.toContain(page);
      expect(ids(PEOPLE["a team admin"])).toContain(page);
    }
  });

  it("drops the place's sections for a paired client, which keeps only the app's own", () => {
    expect(ids(fullContext({ client: true }))).toEqual(["general", "appearance", "voice-sound", "shortcuts", "advanced", "about"]);
  });
});

describe("old links", () => {
  const legacy = Object.keys(LEGACY_SETTINGS) as AppSettingsSection[];
  it.each(legacy)("sends %s to a page that exists, for every person", (id) => {
    for (const ctx of Object.values(PEOPLE)) {
      const target = resolveSettingsTarget(id, ctx);
      expect(SETTINGS_PAGES.find((page) => page.id === target.page)?.when(ctx)).toBe(true);
    }
  });

  it("lands each old page where the design says", () => {
    const ctx = fullContext();
    const where = (id: AppSettingsSection) => resolveSettingsTarget(id, ctx);
    expect(where("phone")).toEqual({ page: "computers" });
    expect(where("companion")).toEqual({ page: "computers" });
    expect(where("remote")).toEqual({ page: "computers" });
    expect(resolveSettingsTarget("remote", fullContext({ here: false, cloud: true }))).toEqual({ page: "computers" });
    expect(resolveSettingsTarget("remote", fullContext({ client: true }))).toEqual({ page: "general" });
    expect(where("engines")).toEqual({ page: "ai-models", anchor: "providers" });
    expect(where("connections")).toEqual({ page: "ai-models", anchor: "ai-keys" });
    expect(where("imageGeneration")).toEqual({ page: "ai-models", anchor: "images" });
    expect(where("computer")).toEqual({ page: "computers" });
    expect(where("logins")).toEqual({ page: "privacy-data" });
    expect(where("cloudAccount")).toEqual({ page: "general" });
    expect(where("organization")).toEqual({ page: "general" });
    expect(where("desktopWorkspaces")).toEqual({ page: "computers", anchor: "your-computers" });
    expect(where("backups")).toEqual({ page: "privacy-data", anchor: "take-out" });
    expect(where("import")).toEqual({ page: "privacy-data", anchor: "bring-in" });
    expect(where("activity")).toEqual({ page: "privacy-data", anchor: "activity" });
    expect(resolveSettingsTarget("activity", fullContext({ desktop: false }))).toEqual({ page: "privacy-data", anchor: "activity" });
    expect(where("experimental")).toEqual({ page: "features", anchor: "early" });
    expect(where("skills")).toEqual({ page: "team-defaults" });
    expect(resolveSettingsTarget("skills", fullContext({ skills: true }))).toEqual({ page: "team-defaults", anchor: "skills" });
    expect(where("updates")).toEqual({ page: "about", anchor: "updates" });
    expect(resolveSettingsTarget("updates", PEOPLE["My Cloud in a browser (owner)"])).toEqual({ page: "general" });
    expect(where("usage")).toEqual({ page: "ai-models" });
  });

  it("opens General, saying so, when the section can't exist on this place", () => {
    expect(resolveSettingsTarget("botAccess", fullContext({ client: true }))).toEqual({ page: "general", missing: "team-defaults" });
  });
});

describe("search", () => {
  it.each(["this server"])("puts Computers first for “%s”", (query) => {
    expect(first(query)).toMatchObject({ page: "computers" });
  });

  it.each(["name", "my name", "photo", "avatar", "profile", "profile picture"])("puts About you first for “%s”", (query) => {
    expect(first(query)?.anchor).toBe("about-you");
  });

  it.each(["spending", "cost", "tokens"])("puts Spending first for “%s”", (query) => expect(first(query)?.page).toBe("ai-models"));
  it("puts General › Notifications first for “notifications”", () => expect(first("notifications")?.anchor).toBe("notifications"));
  it("puts Voice & sound › Sound effects first for “sounds”", () => {
    expect(first("sounds")).toMatchObject({ page: "voice-sound", anchor: "sounds" });
  });
  it.each(["password", "login"])("puts Privacy & data first for “%s”", (query) => expect(first(query)?.page).toBe("privacy-data"));
  it.each(["dark mode", "night mode"])("puts Light or dark first for “%s”", (query) => expect(first(query)?.id).toBe("light-dark"));
  it.each(["sign in", "log in", "log out"])("puts General first for “%s”", (query) => expect(first(query)?.page).toBe("general"));
  it.each(["wallpaper", "background"])("puts Sidebar picture first for “%s”", (query) => expect(first(query)?.id).toBe("sidebar-picture"));
  it.each(["cancel", "billing", "invoice", "refund"])("finds nothing for the removed plan words “%s”", (query) => expect(find(query)).toEqual([]));
  it("puts AI & models › Providers first for “subscription” (a model subscription)", () => expect(first("subscription")?.id).toBe("providers"));
  it("finds Connector Hub from Default, marked Power mode, first for “connector hub”", () => {
    const simple = fullContext({ power: false });
    expect(find("connector hub", simple)[0]).toMatchObject({ entry: { id: "connector-hub", page: "connected-apps", anchor: "connector-hub" }, power: true });
    expect(find("connector hub", fullContext())[0]).toMatchObject({ entry: { id: "connector-hub" }, power: undefined });
    for (const query of ["connector", "connectors", "mcp"]) {
      expect(find(query, simple).map((hit) => hit.entry.id), query).toContain("connector-hub");
    }
    expect(find("connector hub", { ...PEOPLE["a team member"], power: false })).toEqual([]);
  });
  it.each(["voice", "microphone", "dictation"])("puts the Talk shortcut first for “%s” on the desktop", (query) => expect(first(query)?.id).toBe("talk"));
  it("puts All bots on Team Defaults", () => expect(first("all bots")?.page).toBe("team-defaults"));
  it.each(["kimi", "hidden providers", "unhide"])("puts AI & models › Providers first for “%s”", (query) => expect(first(query)?.id).toBe("providers"));
  it("finds AI & models › Providers for “cursor” beside importing from Cursor", () => expect(find("cursor").map((hit) => hit.entry.id)).toEqual(expect.arrayContaining(["providers", "ai-apps"])));
  it("opens an old link to Activity", () => {
    expect(resolveSettingsTarget("activity", fullContext({ power: false }))).toEqual({ page: "privacy-data", anchor: "activity", power: true });
    expect(resolveSettingsTarget("activity", fullContext())).toEqual({ page: "privacy-data", anchor: "activity" });
    expect(resolveSettingsTarget("activity", fullContext({ desktop: false, admin: false, power: false }))).toEqual({ page: "privacy-data" });
  });

  it("opens a link to the governance audit beside Activity", () => {
    expect(resolveSettingsTarget("governanceAudit", fullContext({ power: false }))).toEqual({ page: "privacy-data", anchor: "governance-audit", power: true });
    expect(resolveSettingsTarget("governanceAudit", fullContext())).toEqual({ page: "privacy-data", anchor: "governance-audit" });
    expect(resolveSettingsTarget("governanceAudit", fullContext({ desktop: false, admin: false, power: false }))).toEqual({ page: "privacy-data" });
    expect(first("governance", fullContext())?.id).toBe("governance-audit");
  });

  it("finds Repeat computer tasks without AI only where the server can repeat saved steps", () => {
    const simple = fullContext({ power: false });
    expect(find("saved", simple).map((hit) => hit.entry.id)).toContain("saved-steps");
    for (const ctx of [{ ...simple, savedSteps: false }, { ...simple, savedSteps: undefined }, fullContext({ savedSteps: false })]) {
      expect(find("saved", ctx).map((hit) => hit.entry.id)).not.toContain("saved-steps");
      expect(find("repeat", ctx)).toEqual([]);
    }
  });

  it("finds Activity in Privacy & data for an admin, on the desktop or in a browser", () => {
    expect(first("activity", PEOPLE["a team admin"])?.anchor).toBe("activity");
    expect(find("activity", fullContext()).some((hit) => hit.entry.anchor === "activity")).toBe(true);
    expect(find("activity", PEOPLE["a team member"]).some((hit) => hit.entry.anchor === "activity")).toBe(false);
  });

  describe.each([["Default", false], ["Power", true]] as const)("Import & export in %s", (_mode, power) => {
    const owner = fullContext({ power });
    it.each(["grok", "grok bot", "move from"])("puts Move from Grok Bot first for “%s”, with no Power tag", (query) => {
      expect(find(query, owner)[0]).toMatchObject({ entry: { id: "grok-move", page: "privacy-data", anchor: "grok-move" }, power: undefined });
    });

    it.each(["import", "bring", "export", "backup", "restore"])("lands “%s” on Privacy & data", (query) => {
      const hit = find(query, owner).find((found) => !found.entry.id.startsWith("page:"));
      expect(hit?.entry.page, query).toBe("privacy-data");
      expect(hit?.power, query).toBeUndefined();
    });

    it("finds each row by its natural words", () => {
      const found = (query: string) => find(query, owner).map((hit) => hit.entry.id);
      expect(found("import")).toEqual(expect.arrayContaining(["page:privacy-data", "grok-move", "ai-apps", "backup-import", "bring-in"]));
      expect(found("export")).toEqual(expect.arrayContaining(["page:privacy-data", "backup-export", "take-out"]));
      expect(found("backup")).toEqual(expect.arrayContaining(["backup-export", "backup-import"]));
      expect(first("restore", owner)?.id).toBe("backup-import");
    });

    it("offers a team's member none of it, and a team's admin all of it", () => {
      for (const query of ["grok", "import", "export", "backup", "restore", "bring"]) {
        expect(find(query, { ...PEOPLE["a team member"], power }).filter((hit) => hit.entry.page === "privacy-data" && !hit.entry.id.startsWith("page:")), query).toEqual([]);
        expect(find(query, { ...PEOPLE["a team admin"], power }).find((hit) => !hit.entry.id.startsWith("page:"))?.entry.page, query).toBe("privacy-data");
      }
    });
  });

  it("lists the Privacy & data rows", () => {
    const data = SETTINGS_INDEX.filter((entry) => entry.page === "privacy-data").map((entry) => entry.id);
    expect(data).toEqual(["vault", "grok-move", "ai-apps", "backup-import", "bring-in", "backup-export", "take-out", "move", "storage", "activity", "governance-audit", "safety", "safety-approval", "safety-allowlist"]);
  });

  it("finds Power rows from Default too, so they can be used in place", () => {
    expect(find("parallel threads", fullContext({ power: false }))[0]?.power).toBe(true);
  });

  it("lists This computer's rows under On your other places on My Cloud's rail, and never with one place", () => {
    const move = find("move back", PEOPLE["My Cloud's page in the desktop window"]);
    expect(move.find((hit) => hit.entry.id === "move")?.elsewhere).toBe(true);
    // With one place there is nowhere else for it to live.
    expect(find("move back", fullContext({ here: false, cloud: true, places: false }))).toEqual([]);
    expect(find("move back", PEOPLE["My Cloud in a browser (owner)"]).some((hit) => hit.entry.id === "move")).toBe(false);
  });

  it("finds nothing for nonsense, and never a row a team's member can't open", () => {
    expect(find("zzqx")).toEqual([]);
    expect(find("members", { ...PEOPLE["a team member"], power: false })[0]).toMatchObject({ entry: { id: "members" }, power: true });
  });

  it("has a label in English for every row, and every row's page is a real page", () => {
    for (const entry of SETTINGS_INDEX) {
      expect(en[entry.labelKey], entry.id).toBeTruthy();
      expect(SETTINGS_PAGES.some((page) => page.id === entry.page), entry.id).toBe(true);
    }
  });

  describe("by description", () => {
    const described = (query: string, ctx: SettingsContext = fullContext()) => searchSettings(query, ctx,
      (entry) => t(entry.labelKey), (page) => t(page.labelKey),
      (entry) => entry.descriptionKey ? t(entry.descriptionKey, { place: "This computer", bot: "" }) : "");
    it("finds About you by what bots call you", () => {
      expect(described("call you")[0]?.entry.id).toBe("about-you");
    });
    it("finds Approval mode by asking before it acts", () => {
      expect(described("asks before it acts")[0]?.entry.id).toBe("safety-approval");
    });
    it("finds Density by how much space rows use", () => {
      expect(described("space rows and lists")[0]?.entry.id).toBe("density");
    });
    it("still ranks a name match above a description match", () => {
      expect(described("density")[0]?.entry.id).toBe("density");
      expect(described("density")[0]?.score).toBeGreaterThan(described("space rows and lists")[0]?.score ?? 0);
    });
    it("has an English description for every described row", () => {
      for (const entry of SETTINGS_INDEX.filter((row) => row.descriptionKey)) {
        expect(en[entry.descriptionKey!], entry.id).toBeTruthy();
      }
    });
  });
});
