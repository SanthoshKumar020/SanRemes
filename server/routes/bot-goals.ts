// A bot's goals: list, create and edit. The same routes answer on the
// desktop server and, through the Bot API door, on the webhook receiver.
import { GoalsStore } from "../goals/store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface BotGoalsRouteDeps {
  store: GoalsStore;
}

const defaults = (): BotGoalsRouteDeps => ({ store: new GoalsStore() });

export function createBotGoalsRoutes(deps: BotGoalsRouteDeps = defaults()): RouteHandler {
  return async ({ req, res, path, method, json, readBody }) => {
    const m = path.match(/^\/api\/bots\/([\w-]+)\/goals(?:\/([\w-]{1,128}))?$/);
    if (!m) return PASS;
    const botId = m[1]!;
    if (method === "GET" && !m[2]) return json(res, 200, { goals: deps.store.list(botId) });
    if (method === "POST" && !m[2]) {
      const goal = deps.store.create(botId, await readBody(req, 64_000));
      if (!goal) return json(res, 400, { error: "A goal needs a title." });
      return json(res, 201, goal);
    }
    if (method === "PATCH" && m[2]) {
      const goal = deps.store.update(botId, m[2], await readBody(req, 64_000));
      if (!goal) return json(res, 404, { error: "no such goal" });
      return json(res, 200, goal);
    }
    return PASS;
  };
}
