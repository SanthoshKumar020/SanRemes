import { PASS, type RouteHandler } from "./table.ts";
import { stepLabel, type Recipe } from "../saved-steps/rules.ts";

export interface SavedStepsRouteDeps {
  bot(id: string): unknown;
  forget(botId: string, recipeId: string): boolean;
  list(botId: string): Recipe[];
}

const RECIPE_ID = /^[\w-]{1,64}$/;

/** A saved workflow as the surface shows it: the request in the person's words and each step's plain label. Step
 * arguments never leave the server: they can hold text the person typed. */
export interface SavedWorkflowStep {
  tool: string;
  label: string;
}

export interface SavedWorkflow {
  id: string;
  request: string;
  createdAt: number;
  lastUsedAt: number;
  steps: SavedWorkflowStep[];
}

function workflowOf(recipe: Recipe): SavedWorkflow {
  return {
    id: recipe.id,
    request: recipe.request,
    createdAt: recipe.createdAt,
    lastUsedAt: recipe.lastUsedAt,
    steps: recipe.steps.map((step) => ({ tool: step.tool, label: stepLabel(step) })),
  };
}

/** Not in CLIENT_ALLOW (server/request-auth.ts): only the owner and admins forget a saved recipe. */
export function createSavedStepsRoutes(deps: SavedStepsRouteDeps): RouteHandler {
  return async ({ res, path, method, json }) => {
    const m = path.match(/^\/api\/bots\/([\w-]+)\/saved-steps(?:\/([^/]+))?$/);
    if (!m) return PASS;
    if (!deps.bot(m[1])) return json(res, 404, { error: "bot not found" });
    if (method === "GET" && !m[2]) {
      return json(res, 200, { workflows: deps.list(m[1]!).map(workflowOf) });
    }
    if (method !== "DELETE" || !m[2]) return PASS;
    if (!RECIPE_ID.test(m[2])) return json(res, 400, { error: "recipe id must be letters, digits, - or _" });
    return json(res, 200, { forgotten: deps.forget(m[1]!, m[2]) });
  };
}
