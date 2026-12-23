import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
import { track } from "@/lib/analytics";
import { CLOUD_SOURCES } from "@/lib/cloud-plan";
import { cloudAccountBridge, cloudWebHop, openCloudOnWeb } from "./cloud-add-web";

const SITE = "https://cloud.example.test";
const TEAM_PAGE = "https://admin.example.test/cloud";
const away = { cloudHome: false };
const withSite = { cloudHome: false, cloudSite: SITE };

afterEach(() => { vi.unstubAllGlobals(); vi.mocked(track).mockClear(); });

describe("Add a Cloud without the desktop's own sign-in", () => {
  it("opens the plan's checkout on the configured Cloud website, tagged with the button that asked", () => {
    expect(cloudWebHop({ source: "app_onboarding" }, withSite)!).toEqual({ url: `${SITE}/pro/buy?src=app_onboarding`, via: "web", plan: "pro" });
    expect(cloudWebHop({ source: "app_card" }, withSite)!.url).toBe(`${SITE}/pro/buy?src=app_card`);
    expect(cloudWebHop({ source: "app_whats_new_pro" }, withSite)!.url).toBe(`${SITE}/pro/buy?src=app_whats_new_pro`);
    expect(cloudWebHop({ source: "app_whats_new_team" }, withSite)).toEqual({ url: `${SITE}/pro/buy?plan=team&src=app_whats_new_team`, via: "web", plan: "team" });
    for (const source of CLOUD_SOURCES) expect(new URL(cloudWebHop({ source }, withSite)!.url).searchParams.get("src"), source).toBe(source);
  });

  it("uses the team's own Cloud page as the checkout's site when that is all that is configured", () => {
    expect(cloudWebHop({ source: "app_settings" }, { cloudHome: false, teamCloudPage: TEAM_PAGE })!.url)
      .toBe("https://admin.example.test/pro/buy?src=app_settings");
  });

  it("opens nothing when no Cloud site is configured: no placeholder address is ever used", () => {
    for (const source of CLOUD_SOURCES) expect(cloudWebHop({ source }, away), source).toBeNull();
    expect(cloudWebHop({ source: "app_card" }, { cloudHome: true })).toBeNull();
    expect(cloudWebHop({ source: "app_settings", signIn: true }, away)).toBeNull();
  });

  it("Sign in, and anything asked on a Cloud, opens the account's own page on the Cloud website instead of a second checkout", () => {
    expect(cloudWebHop({ source: "app_settings", signIn: true }, withSite)).toEqual({ url: `${SITE}/cloud?src=app_settings`, via: "cloud_page" });
    expect(cloudWebHop({ source: "app_card" }, { cloudHome: true, teamCloudPage: TEAM_PAGE })!).toEqual({ url: `${TEAM_PAGE}?src=app_card`, via: "cloud_page" });
    expect(cloudWebHop({ source: "app_settings" }, { cloudHome: true, teamCloudPage: TEAM_PAGE })!.url)
      .toBe(`${TEAM_PAGE}?src=app_settings`);
    expect(cloudWebHop({ source: "app_settings", signIn: true }, { cloudHome: false, teamCloudPage: TEAM_PAGE })!.url)
      .toBe(`${TEAM_PAGE}?src=app_settings`);
  });

  it("opens a new tab in a browser, through main on a desktop, and counts the hop; nothing when unconfigured", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    openCloudOnWeb({ source: "app_onboarding" }, withSite);
    expect(open).toHaveBeenCalledExactlyOnceWith(`${SITE}/pro/buy?src=app_onboarding`, "_blank", "noopener,noreferrer");
    expect(track).toHaveBeenCalledExactlyOnceWith("cloud_checkout_opened", { plan: "pro", source: "app_onboarding", via: "web" });
    const openExternal = vi.fn(async () => {});
    vi.stubGlobal("window", { open, ogb: { openExternal, remoteClient: { active: true } } });
    openCloudOnWeb({ source: "app_card" }, { cloudHome: true, teamCloudPage: TEAM_PAGE });
    expect(openExternal).toHaveBeenCalledExactlyOnceWith(`${TEAM_PAGE}?src=app_card`);
    expect(open).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenLastCalledWith("cloud_checkout_opened", { source: "app_card", via: "cloud_page" });
    openCloudOnWeb({ source: "app_card" }, away);
    expect(open).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledTimes(2);
  });

  it("only the desktop's own page has the sign-in Add a Cloud runs on", () => {
    const cloudAccount = { state: vi.fn() };
    vi.stubGlobal("window", {});
    expect(cloudAccountBridge()).toBeUndefined();
    vi.stubGlobal("window", { ogb: { cloudAccount, remoteClient: { active: true } } });
    expect(cloudAccountBridge()).toBeUndefined();
    vi.stubGlobal("window", { ogb: { cloudAccount, remoteClient: { active: false } } });
    expect(cloudAccountBridge()).toBe(cloudAccount);
  });
});
