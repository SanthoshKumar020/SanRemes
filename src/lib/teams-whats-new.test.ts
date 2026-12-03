import { describe, expect, it } from "vitest";
import type { CloudAccountState } from "../../electron/cloud-account.mjs";
import { TEAMS_SOURCE, teamsAction, startTeamsUrl } from "./teams-whats-new";

const SITE = "https://cloud.example.test";
const team = { id: "t", name: "Team", cloudPage: "https://admin.example.test/cloud" };
const free = { plan: "free" as const, status: "inactive" as const, expiresAt: null, version: 1 };
const pro = { plan: "pro" as const, status: "active" as const, expiresAt: 1_900_000_000_000, version: 2 };
const account = (extra: Partial<CloudAccountState> = {}): CloudAccountState => ({ status: "connected", account: { id: "a", email: "person@example.test" },
  entitlement: free, ...extra });

describe("the Teams popup's offer", () => {
  it("on a Team Cloud, its Owner and Admins invite people from the team's People page and its members are only told", () => {
    expect(teamsAction({ team, viewer: { teamRole: "owner", canSave: true }, account: account({ entitlement: pro }) })).toEqual(
      { kind: "invite", url: "https://admin.example.test/cloud/team/t/people?do=invite" });
    expect(teamsAction({ team, viewer: { teamRole: "admin", canSave: true }, account: account({ entitlement: pro }) })).toEqual(
      { kind: "invite", url: "https://admin.example.test/cloud/team/t/people?do=invite" });
    expect(teamsAction({ team, viewer: { teamRole: "member", canSave: false }, account: account({ entitlement: pro }) })).toEqual({ kind: "got-it" });
    expect(teamsAction({ team: null, viewer: null, account: account({ teams: [{ id: "t", name: "Team", role: "member" as const, machine: null }] }) })).toEqual({ kind: "got-it" });
    expect(teamsAction({ team: null, viewer: null, account: null })).toEqual({ kind: "start", inApp: false, url: null });
  });

  it("everyone else starts a team: in the app's own Add a Cloud with a plan of their own, else on the Cloud website", () => {
    expect(teamsAction({ team: null, viewer: null, account: account({ entitlement: pro, site: SITE }), canAddCloud: true })).toEqual(
      { kind: "start", inApp: true, url: `${SITE}/pro/buy?plan=team&src=${TEAMS_SOURCE}` });
    expect(teamsAction({ team: null, viewer: null, account: account({ entitlement: pro }), canAddCloud: true })).toEqual(
      { kind: "start", inApp: false, url: null });
    expect(teamsAction({ team: null, viewer: null, account: account({ entitlement: pro, site: SITE }), canAddCloud: false })).toEqual(
      { kind: "start", inApp: false, url: `${SITE}/pro/buy?plan=team&src=${TEAMS_SOURCE}` });
    expect(teamsAction({ team: null, viewer: null, account: account({ site: SITE }) })).toEqual(
      { kind: "start", inApp: false, url: `${SITE}/pro/buy?plan=team&src=${TEAMS_SOURCE}` });
    expect(teamsAction({ team: null, viewer: null, account: account() })).toEqual({ kind: "start", inApp: false, url: null });
  });

  it("the website's Get Team is tagged for this popup, and there is no link at all when no Cloud site is configured", () => {
    expect(TEAMS_SOURCE).toBe("app_whats_new_teams");
    expect(startTeamsUrl(SITE)).toBe(`${SITE}/pro/buy?plan=team&src=${TEAMS_SOURCE}`);
    expect(startTeamsUrl("https://sanremes-cloud-staging.fly.dev")).toBe("https://sanremes-cloud-staging.fly.dev/pro/buy?plan=team&src=app_whats_new_teams");
    expect(startTeamsUrl(null)).toBeNull();
    expect(startTeamsUrl(undefined)).toBeNull();
  });
});
