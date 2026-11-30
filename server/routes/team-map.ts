// GET /api/team-map: the bots the viewer may see, their DM collaborations,
// and the handoffs live between them.
import type { LiveHandoffEdge } from "../coordinator.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface TeamMapRouteDeps {
  store: Store;
  visibleFor(auth: RequestAuth): { bot(id: string): boolean; group(id: string): boolean };
  liveEdges(): LiveHandoffEdge[];
  lastRowAt(threadId: string): number | undefined;
}

// Prompts and replies never leave their transcripts: this projection carries only ids, relationships, labels and timestamps.
export function createTeamMapRoutes(deps: TeamMapRouteDeps): RouteHandler {
  return async ({ res, path, method, auth, json }) => {
    if (method === "GET" && path === "/api/team-map") {
      const visible = deps.visibleFor(auth);
      const mapped = new Set(deps.store.bots.filter((bot) => !bot.hidden && visible.bot(bot.id)).map((bot) => bot.id));
      const collaborations = deps.store.groups
        .filter(
          (group) =>
            group.dm === true &&
            group.memberIds.length === 2 &&
            group.memberIds.every((botId) => mapped.has(botId)),
        )
        .map((group) => ({
          groupId: group.id,
          botIds: [group.memberIds[0], group.memberIds[1]] as [string, string],
          lastAt: deps.lastRowAt(group.threadId) ?? group.createdAt,
        }))
        .sort((a, b) => b.lastAt - a.lastAt);
      const handoffs = deps.liveEdges()
        .filter((edge) =>
          mapped.has(edge.sourceBotId)
          && mapped.has(edge.targetBotId)
          && (!edge.groupId || visible.group(edge.groupId)));
      const links = (state: "queued" | "running") =>
        handoffs.flatMap(({ state: edgeState, ...link }) => edgeState === state ? [link] : []);
      return json(res, 200, {
        collaborations,
        queued: links("queued"),
        running: links("running"),
      });
    }
    return PASS;
  };
}
