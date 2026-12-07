import type { CloudAccountState } from "../../electron/cloud-account.mjs";
import { track } from "@/lib/analytics";
import { teamPeoplePage } from "@/lib/app-links";
import { TEAMS_NOTICE } from "@/lib/notices";
import { whatsNewAudience } from "@/lib/whats-new";
import type { WelcomeViewer } from "@/lib/onboarding";

/** What the Teams popup offers this person: on a Team Cloud, its Owner and Admins invite people from the team's People
 * page and its members are only told, as is a desktop whose Cloud sign-in is already in a team; everyone else starts a
 * team for free, as a department on this desktop. */
export type TeamsAction =
  | { kind: "invite"; url: string }
  | { kind: "got-it" }
  | { kind: "start" };

export function teamsAction({ team, viewer, account }: {
  team: { id: string; cloudPage?: string } | null | undefined;
  viewer: Pick<WelcomeViewer, "canSave" | "teamRole"> | null;
  /** This desktop's SanRemes Cloud sign-in, on its own page; null elsewhere. */
  account: CloudAccountState | null;
}): TeamsAction {
  if (team) {
    const admin = viewer?.teamRole === "owner" || viewer?.teamRole === "admin" || (viewer?.teamRole === undefined && viewer?.canSave === true);
    const url = admin ? teamPeoplePage(team, "invite") : null;
    return url ? { kind: "invite", url } : { kind: "got-it" };
  }
  const audience = account === null ? null : whatsNewAudience(account);
  if (audience === "team") return { kind: "got-it" };
  return { kind: "start" };
}

export type TeamsStep = "seen" | "invite" | "start_team" | "got_it" | "not_now" | "close";
type TeamsAudience = "team_admin" | "team_member" | "no_team";

export function teamsAudience(action: TeamsAction): TeamsAudience {
  return action.kind === "invite" ? "team_admin" : action.kind === "got-it" ? "team_member" : "no_team";
}

/** The `whats_new` event, as the earlier popup counts its steps, under this popup's campaign. */
export function reportTeams(action: TeamsStep, shown: TeamsAction) {
  track("whats_new", { action, slide: "teams", audience: teamsAudience(shown), campaign: TEAMS_NOTICE });
}
