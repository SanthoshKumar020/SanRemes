import { describe, expect, it } from "vitest";
import type { CloudAccountState } from "../../electron/cloud-account.mjs";
import { teamsAction } from "./teams-whats-new";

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
    expect(teamsAction({ team: null, viewer: null, account: null })).toEqual({ kind: "start" });
  });

  it("everyone else starts a team for free, as a department on this desktop, whatever Cloud they have", () => {
    expect(teamsAction({ team: null, viewer: null, account: account({ entitlement: pro, site: SITE }) })).toEqual({ kind: "start" });
    expect(teamsAction({ team: null, viewer: null, account: account({ entitlement: pro }) })).toEqual({ kind: "start" });
    expect(teamsAction({ team: null, viewer: null, account: account({ site: SITE }) })).toEqual({ kind: "start" });
    expect(teamsAction({ team: null, viewer: null, account: account() })).toEqual({ kind: "start" });
    expect(teamsAction({ team: null, viewer: null, account: null })).toEqual({ kind: "start" });
  });
});
