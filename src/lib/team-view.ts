export type TeamView = "bots" | "systems" | "registry";

let requestedView: TeamView | null = null;

/** Home's "Install a team" lands the Team page on its ready-teams gallery. */
export function requestTeamView(view: TeamView): void {
  requestedView = view;
}

export function consumeRequestedTeamView(): TeamView | null {
  const view = requestedView;
  requestedView = null;
  return view;
}
