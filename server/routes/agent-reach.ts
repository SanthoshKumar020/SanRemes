// The internal calls behind the agents server's agent_reach tool.
//
// The handler runs inside index.ts's /api/internal/ block, after the capability bearer <redacted> checked (the route table runs
// before that block). It re-checks the bot's own research switch and the person's per-channel opt-ins on every call:
// the tool list a bot was shown at the start of its turn is not permission to read a login-walled channel. The CLI
// itself runs on this computer, read-only, through server/agent-reach.ts; its absence is a setup sentence, not a 500.
import type { ServerResponse } from "node:http";
import { z } from "zod";

import type { json as sendJson } from "../harness/http.ts";
import {
  AGENT_REACH_MESSAGES,
  AgentReachError,
  agentReachChannelNeedsLogin,
  isAgentReachChannel,
  isAgentReachChannelAllowed,
  listAgentReachChannels,
  readAgentReachUrl,
  searchAgentReach,
  type AgentReachRunner,
} from "../agent-reach.ts";
import { PASS } from "./table.ts";

export interface AgentReachRouteDeps {
  /** The bot's research switch: on unless switched off. */
  botEnabled: (botId: string) => boolean;
  /** The login channels the person opted in to, by channel name. */
  optedInChannels: () => ReadonlySet<string>;
  /** Tests pass a fake runner; the server runs the real CLI. */
  runner?: AgentReachRunner;
}

export interface AgentReachInternalContext {
  method: string;
  path: string;
  res: ServerResponse;
  json: typeof sendJson;
  /** The capability's own bot, never a body field. */
  botId: string;
  /** index.ts's readInternalBody: re-checks the capability after the read. */
  readBody: () => Promise<unknown>;
}

const AGENT_REACH_PREFIX = "/api/internal/agent-reach/";
const AGENT_REACH_ACTIONS = new Set(["read", "search", "channels"]);

function statusFor(code: string): number {
  if (code === "bad_input") return 400;
  if (code === "not_found") return 404;
  if (code === "rate_limited") return 429;
  if (code === "not_installed" || code === "not_configured" || code === "need_login") return 403;
  return 502;
}

const readBody = z.object({ url: z.string().trim().min(1).max(2000).url() });
const searchBody = z.object({ channel: z.string().min(1).max(32), query: z.string().trim().min(1).max(512) });

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new AgentReachError("bad_input", `${issue?.path.join(".") || "input"}: ${issue?.message ?? "invalid"}`);
}

export function createAgentReachInternalRoutes(deps: AgentReachRouteDeps) {
  return async (ctx: AgentReachInternalContext): Promise<typeof PASS | void> => {
    if (ctx.method !== "POST") return PASS;
    if (!ctx.path.startsWith(AGENT_REACH_PREFIX)) return PASS;
    const action = ctx.path.slice(AGENT_REACH_PREFIX.length);
    if (!AGENT_REACH_ACTIONS.has(action)) return PASS;
    if (!deps.botEnabled(ctx.botId)) return void ctx.json(ctx.res, 403, { error: "Research is off for this bot. Turn it on in this bot's settings under Access." });
    const body = await ctx.readBody();
    try {
      if (action === "channels") {
        return void ctx.json(ctx.res, 200, { channels: await listAgentReachChannels(deps.runner) });
      }
      if (action === "read") {
        const input = parse(readBody, body);
        return void ctx.json(ctx.res, 200, await readAgentReachUrl(deps.runner, input.url));
      }
      const input = parse(searchBody, body);
      if (!isAgentReachChannel(input.channel)) throw new AgentReachError("bad_input", `unknown Agent Reach channel "${input.channel}": run agent_reach channels to list them.`);
      const optedIn = deps.optedInChannels();
      if (!isAgentReachChannelAllowed(input.channel, optedIn)) {
        throw new AgentReachError(
          "need_login",
          agentReachChannelNeedsLogin(input.channel)
            ? AGENT_REACH_MESSAGES.loginChannelOff(input.channel)
            : AGENT_REACH_MESSAGES.notConfigured,
        );
      }
      return void ctx.json(ctx.res, 200, await searchAgentReach(deps.runner, input.channel, input.query));
    } catch (error) {
      if (!(error instanceof AgentReachError)) throw error;
      ctx.json(ctx.res, statusFor(error.code), { error: error.message, code: error.code });
    }
  };
}
