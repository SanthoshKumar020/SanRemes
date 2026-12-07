// Companion nodes over HTTP. The desktop lists its nodes, registers a paired
// phone as one, and asks it for device-local actions; every action waits for
// the owner's approval on the desktop before the phone may collect it. The
// phone polls for its approved actions, runs them, and posts the result back.
// A phone proves itself with its session and the companion headers live calls
// already use; its device id is its session id, never one it chose.
import { DATA_DIR } from "../config.ts";
import type { RequestAuth } from "../request-auth.ts";
import { CompanionNodes } from "../companion-nodes.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

const NODE = /^\/api\/companion-nodes\/([\w-]{1,128})$/u;
const NODE_ACTIONS = /^\/api\/companion-nodes\/([\w-]{1,128})\/actions$/u;
const NODE_DECIDE = /^\/api\/companion-nodes\/([\w-]{1,128})\/actions\/([\w-]{1,128})\/(approve|deny)$/u;
const NODE_VERB = /^\/api\/companion-nodes\/([\w-]{1,128})\/(register|unregister|enable)$/u;
const ME_RESULT = /^\/api\/companion-nodes\/me\/actions\/([\w-]{1,128})\/result$/u;

export interface CompanionNodeRouteDeps {
  dataDir?: string;
  isOwner(auth: RequestAuth): boolean;
  /** The phones paired with this computer, as the desktop lists them. */
  pairedDevices(): Array<{ id: string; label: string }>;
  now?: () => number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The phone calling as itself: a session, the companion marker, and the
 * device header naming that same session. Anything else is not the phone. */
function phoneDevice(req: RouteContext["req"], auth: RequestAuth): string | null {
  if (auth.kind !== "session") return null;
  if (req.headers["x-sanremes-companion"] !== "1") return null;
  const device = req.headers["x-sanremes-companion-device"];
  return typeof device === "string" && device === auth.session.id ? device : null;
}

export function createCompanionNodeRoutes(deps: CompanionNodeRouteDeps): RouteHandler {
  const nodes = new CompanionNodes({ dataDir: deps.dataDir ?? DATA_DIR, now: deps.now });

  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (!path.startsWith("/api/companion-nodes")) return PASS;
    const body = async (): Promise<Record<string, unknown>> => {
      try {
        const parsed = await readBody(req);
        return isRecord(parsed) ? parsed : {};
      } catch {
        return {};
      }
    };

    if (path === "/api/companion-nodes") {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      if (!deps.isOwner(auth)) return json(res, 403, { error: "Only the owner can list companion nodes." });
      return json(res, 200, { nodes: nodes.listNodes() });
    }

    if (path === "/api/companion-nodes/me") {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      const device = phoneDevice(req, auth);
      if (!device) return json(res, 403, { error: "Only a paired phone can read its own node." });
      const node = nodes.node(device);
      if (!node) return json(res, 404, { error: "This phone is not a companion node yet." });
      return json(res, 200, { node });
    }

    if (path === "/api/companion-nodes/me/register") {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      const device = phoneDevice(req, auth);
      if (!device) return json(res, 403, { error: "Only a paired phone can register itself as a node." });
      const node = nodes.register(device, auth.kind === "session" ? auth.session.label || "Phone" : "Phone");
      if (!node) return json(res, 400, { error: "That phone could not be registered as a node." });
      return json(res, 201, { node });
    }

    if (path === "/api/companion-nodes/me/actions") {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      const device = phoneDevice(req, auth);
      if (!device) return json(res, 403, { error: "Only a paired phone can collect its actions." });
      return json(res, 200, { actions: nodes.takeApproved(device) });
    }

    if (path === "/api/companion-nodes/me/report") {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      const device = phoneDevice(req, auth);
      if (!device) return json(res, 403, { error: "Only a paired phone can report its state." });
      const input = await body();
      const node = nodes.touch(device, input.report);
      if (!node) return json(res, 404, { error: "This phone is not a companion node yet." });
      return json(res, 200, { node });
    }

    const meResult = ME_RESULT.exec(path);
    if (meResult) {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      const device = phoneDevice(req, auth);
      if (!device) return json(res, 403, { error: "Only a paired phone can answer its actions." });
      const existing = nodes.action(meResult[1]!);
      if (!existing) return json(res, 404, { error: "That action is not waiting for this phone's answer." });
      if (existing.nodeId !== device) return json(res, 403, { error: "That action belongs to another phone." });
      const action = nodes.complete(meResult[1]!, await body());
      if (!action) return json(res, 404, { error: "That action is not waiting for this phone's answer." });
      return json(res, 200, { action });
    }

    const decide = NODE_DECIDE.exec(path);
    if (decide) {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!deps.isOwner(auth)) return json(res, 403, { error: "Only the owner can decide a node action." });
      const existing = nodes.action(decide[2]!);
      if (!existing || existing.nodeId !== decide[1]) return json(res, 404, { error: "That action is not waiting for approval." });
      const action = decide[3] === "approve" ? nodes.approve(decide[2]!) : nodes.deny(decide[2]!);
      if (!action) return json(res, 404, { error: "That action is not waiting for approval." });
      return json(res, 200, { action });
    }

    const nodeActions = NODE_ACTIONS.exec(path);
    if (nodeActions) {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!deps.isOwner(auth)) return json(res, 403, { error: "Only the owner can ask a node for an action." });
      const input = await body();
      const outcome = nodes.requestAction(nodeActions[1]!, input.kind, input.detail);
      if ("error" in outcome) {
        if (outcome.error === "unknown-node") return json(res, 404, { error: "That phone is not a companion node." });
        if (outcome.error === "node-off") return json(res, 409, { error: "That node is off. Turn it on to ask it for anything." });
        if (outcome.error === "too-many-awaiting") return json(res, 409, { error: "That node already has five actions waiting for approval." });
        if (outcome.error === "bad-detail") return json(res, 400, { error: "A notification needs its text." });
        return json(res, 400, { error: "That is not a node action." });
      }
      return json(res, 201, { action: outcome.action });
    }

    const verb = NODE_VERB.exec(path);
    if (verb) {
      const nodeId = verb[1]!;
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!deps.isOwner(auth)) return json(res, 403, { error: "Only the owner can change companion nodes." });
      if (verb[2] === "register") {
        const label = deps.pairedDevices().find((device) => device.id === nodeId)?.label;
        if (!label) return json(res, 404, { error: "That phone is not paired with this computer." });
        const node = nodes.register(nodeId, label);
        if (!node) return json(res, 400, { error: "That phone could not be registered as a node." });
        return json(res, 201, { node });
      }
      if (verb[2] === "unregister") {
        if (!nodes.unregister(nodeId)) return json(res, 404, { error: "That phone is not a companion node." });
        return json(res, 200, { ok: true });
      }
      const input = await body();
      if (typeof input.enabled !== "boolean") return json(res, 400, { error: "Say whether the node is on." });
      const node = nodes.setEnabled(nodeId, input.enabled);
      if (!node) return json(res, 404, { error: "That phone is not a companion node." });
      return json(res, 200, { node });
    }

    const nodeMatch = NODE.exec(path);
    if (nodeMatch) {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      if (!deps.isOwner(auth)) return json(res, 403, { error: "Only the owner can read a companion node." });
      const node = nodes.node(nodeMatch[1]!);
      if (!node) return json(res, 404, { error: "That phone is not a companion node." });
      return json(res, 200, { node, actions: nodes.listActions(nodeMatch[1]!) });
    }

    return PASS;
  };
}
