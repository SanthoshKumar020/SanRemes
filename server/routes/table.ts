// server/index.ts runs this right after the auth gate, so every handler here is already authenticated.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { announcementRoutes } from "./announcements.ts";
import { cloudSyncRoutes } from "./cloud-sync.ts";
import { ownMcpHttpRoutes } from "./own-mcp-http.ts";
import { webPanelRoutes } from "./web-panels.ts";
import { createAdminEnterpriseRoutes } from "./admin-enterprise.ts";
import { createAgentCheckpointRoutes } from "./agent-checkpoints.ts";
import { createAgentMixerRoutes } from "./agent-mixer.ts";
import { createBotGoalsRoutes } from "./bot-goals.ts";
import { createCalendarAgendaRoutes } from "./calendar-agenda.ts";
import { createCommsRoutes } from "./comms.ts";
import { createDecisionLedgerRoutes } from "./decision-ledger.ts";
import { createDelegationGateRoutes } from "./delegation-gate.ts";
import { createEtaRoutes } from "./eta.ts";
import { createFleetControlRoutes } from "./fleet-control.ts";
import { createGovernanceRoutes } from "./governance.ts";
import { createHeraldRoutes } from "./hermes-herald.ts";
import { createLocalFirstRoutingRoutes } from "./local-first-routing.ts";
import { createMemoryBridgeRoutes } from "./memory-bridge.ts";
import { createModelSyncRoutes } from "./model-sync.ts";
import { createNyxRoutes } from "./nyx.ts";
import { createPasskeyGateRoutes } from "./passkey-gate.ts";
import { createReviewQueueRoutes } from "./review-queue.ts";
import { createSavedTemplatesRoutes } from "./saved-templates.ts";
import { createSessionModeRoutes } from "./session-mode.ts";
import { createSessionReceiptRoutes } from "./session-receipts.ts";
import { createSkillLayersRoutes } from "./skill-layers.ts";
import { createStandingRoutes } from "./standing.ts";
import { createTelegramNotifyRoutes } from "./telegram-notify.ts";

export const PASS: unique symbol = Symbol("route.pass");

export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  path: string;
  method: string;
  auth: RequestAuth;
  json: typeof json;
  readBody: typeof readBody;
}

/** Resolve with PASS to decline; anything else means the request was answered. */
export type RouteHandler = (ctx: RouteContext) => Promise<typeof PASS | void>;

/** Modules with no wiring from index.ts are listed here; index.ts pushes the rest. */
export const ROUTES: RouteHandler[] = [cloudSyncRoutes, ownMcpHttpRoutes, webPanelRoutes, announcementRoutes, createAdminEnterpriseRoutes(), createAgentCheckpointRoutes(), createAgentMixerRoutes(), createBotGoalsRoutes(), createCalendarAgendaRoutes(), createCommsRoutes(), createDecisionLedgerRoutes(), createDelegationGateRoutes(), createEtaRoutes(), createFleetControlRoutes(), createGovernanceRoutes(), createReviewQueueRoutes(), createSavedTemplatesRoutes(), createSessionModeRoutes(), createSessionReceiptRoutes(), createSkillLayersRoutes(), createStandingRoutes(), createHeraldRoutes(), createLocalFirstRoutingRoutes(), createMemoryBridgeRoutes(), createModelSyncRoutes(), createNyxRoutes(), createPasskeyGateRoutes(), createTelegramNotifyRoutes()];

/** True means stop routing. A handler that wrote a response but returned PASS still counts as answered. */
export async function dispatchRoutes(routes: readonly RouteHandler[], ctx: RouteContext): Promise<boolean> {
  for (const route of routes) {
    const out = await route(ctx);
    if (out !== PASS || ctx.res.headersSent || ctx.res.writableEnded) return true;
  }
  return false;
}
