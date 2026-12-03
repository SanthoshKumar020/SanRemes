// GET /api/git/recent-commits?threadId=<id>&limit=<n>: the recent commits of the conversation's working
// folder, newest first. The folder comes from the server's own record of the conversation, never the
// request: a caller that cannot see the thread gets a 404 either way.
import type { RecentCommitsResponse } from "../../shared/git-commits.ts";
import type { VisibleSet } from "../bot-visibility.ts";
import type { RequestAuth } from "../request-auth.ts";
import { recentCommits } from "../git/recent-commits.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export interface GitCommitsRouteDeps {
  store: Pick<Store, "botByThread">;
  /** The conversation's working folder, or null when it has none. */
  cwd(botId: string, threadId: string): string | null;
  visible(auth: RequestAuth): Pick<VisibleSet, "thread">;
}

export function createGitCommitsRoutes(deps: GitCommitsRouteDeps): RouteHandler {
  return async ({ res, path, method, url, auth, json }) => {
    if (method !== "GET" || path !== "/api/git/recent-commits") return PASS;
    const threadId = url.searchParams.get("threadId") ?? "";
    if (!threadId) return void json(res, 400, { error: "recent-commits takes a threadId" });
    const limit = Math.max(1, Math.min(Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT) || DEFAULT_LIMIT, MAX_LIMIT));
    if (!deps.visible(auth).thread(threadId)) return void json(res, 404, { error: "no such conversation" });
    const bot = deps.store.botByThread(threadId);
    if (!bot) return void json(res, 404, { error: "no such conversation" });
    const folder = deps.cwd(bot.id, threadId);
    if (!folder) return void json(res, 200, { state: "no-folder" } satisfies RecentCommitsResponse);
    return void json(res, 200, await recentCommits(folder, { limit }));
  };
}
