import {
  RSI_CAPS,
  validateConfigUi,
  validateImprovementEvent,
  validatePlaybookBullet,
  type ConfigBundle,
  type ImprovementEvent,
  type ImprovementProposal,
  type TelemetryTier,
} from "../../shared/rsi.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { isJson } from "../routes/logins.ts";
import { PASS, type RouteHandler } from "../routes/table.ts";
import { createConfigPoller, type ConfigPoller } from "./config-client.ts";
import { evaluateProposal, runGoldenSet } from "./eval.ts";
import { addBullet, curateBullets, makeBullet, recordBulletFeedback, reflectOnEvents } from "./playbook.ts";
import { ImprovementStore } from "./store.ts";

export interface ImprovementHostDeps {
  store?: ImprovementStore;
  appVersion?: string;
  installId?: string;
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
}

export interface ImprovementHost {
  routes: RouteHandler;
  store: ImprovementStore;
  start(): void;
  stop(): void;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isAllowedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname));
  } catch {
    return false;
  }
}

export function createImprovementHost(deps: ImprovementHostDeps = {}): ImprovementHost {
  const store = deps.store ?? new ImprovementStore();
  const env = deps.env ?? process.env;
  const fetchFn = deps.fetchFn ?? fetch;
  const appVersion = deps.appVersion ?? "0.0.0";
  const poller: ConfigPoller = createConfigPoller({
    store,
    installId: deps.installId ?? store.settings().installId,
    appVersion,
    env,
    fetchFn,
  });

  const forwardEvents = (events: ImprovementEvent[]): void => {
    const settings = store.settings();
    const ingestUrl = settings.ingestUrl || env.SANREMES_RSI_INGEST_URL;
    // Tier 0 (default) never leaves the machine. Tier 1+ forwards metrics only.
    if (settings.tier < 1 || !ingestUrl || !isAllowedUrl(ingestUrl)) return;
    void fetchFn(ingestUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ events, installId: settings.installId, tier: settings.tier }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      // Forwarding is best-effort; the local log is the source of truth.
    });
  };

  const applyProposal = (proposal: ImprovementProposal): { ok: boolean; error?: string } => {
    if (proposal.kind === "playbook" && proposal.bullet) {
      store.savePlaybook(addBullet(store.playbook(), { ...proposal.bullet, approved: true }));
      return { ok: true };
    }
    if (proposal.kind === "config" && proposal.bundle) {
      store.applyConfig(proposal.bundle);
      if (proposal.bundle.playbooks?.length) {
        store.savePlaybook(curateBullets([...store.playbook(), ...proposal.bundle.playbooks]));
      }
      return { ok: true };
    }
    if (proposal.kind === "ui" && proposal.ui) {
      const current = store.currentConfig();
      const bundle: ConfigBundle = current
        ? { ...current, bundleVersion: current.bundleVersion + 1, ui: { ...current.ui, ...proposal.ui } }
        : {
            bundleVersion: 1,
            minAppVersion: appVersion,
            cohort: "local",
            expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
            ui: proposal.ui,
          };
      delete bundle.signature;
      store.applyConfig(bundle);
      return { ok: true };
    }
    return { ok: false, error: "proposal has nothing to apply" };
  };

  const routes: RouteHandler = async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/improvement" && !path.startsWith("/api/improvement/")) return PASS;
    res.setHeader("cache-control", "no-store");
    if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Only the owner can change improvement settings." });
    if (method !== "GET" && method !== "DELETE" && !isJson(req)) {
      return json(res, 415, { error: "content-type must be application/json" });
    }
    const body =
      method === "POST" || method === "PUT" || method === "PATCH"
        ? ((await readBody(req, 131_072).catch(() => null)) as Record<string, unknown> | null)
        : null;
    const badBody = () => json(res, 400, { error: "send a JSON object" });

    if (path === "/api/improvement/settings") {
      if (method === "GET") return json(res, 200, { settings: store.settings() });
      if (method !== "PUT") return json(res, 405, { error: "method not allowed" });
      if (!isRecord(body)) return badBody();
      const patch: { tier?: TelemetryTier; configUrl?: string; ingestUrl?: string } = {};
      if (body.tier !== undefined) {
        if (body.tier !== 0 && body.tier !== 1 && body.tier !== 2) return json(res, 400, { error: "tier must be 0, 1 or 2" });
        patch.tier = body.tier;
      }
      for (const key of ["configUrl", "ingestUrl"] as const) {
        if (body[key] === undefined) continue;
        if (body[key] !== "" && (typeof body[key] !== "string" || !isAllowedUrl(body[key]))) {
          return json(res, 400, { error: `${key} must be an https URL (http only for localhost)` });
        }
        patch[key] = body[key] as string;
      }
      return json(res, 200, { settings: store.saveSettings(patch) });
    }

    if (path === "/api/improvement/events") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!isRecord(body)) return badBody();
      const raw = Array.isArray(body.events) ? body.events : [body];
      if (raw.length > RSI_CAPS.eventsPerBatch) return json(res, 400, { error: "batch too large" });
      const events: ImprovementEvent[] = [];
      for (const item of raw) {
        const parsed = validateImprovementEvent(item);
        if (!parsed.ok) return json(res, 400, { error: parsed.errors.join("; ") });
        events.push(parsed.value);
      }
      for (const event of events) store.appendEvent(event);
      forwardEvents(events);
      return json(res, 200, { accepted: events.length, tier: store.settings().tier });
    }

    if (path === "/api/improvement/events/summary") {
      if (method !== "GET") return json(res, 405, { error: "method not allowed" });
      return json(res, 200, { summary: store.eventSummary(), golden: runGoldenSet() });
    }

    if (path === "/api/improvement/playbook" || path.startsWith("/api/improvement/playbook/")) {
      const id = path.startsWith("/api/improvement/playbook/") ? decodeURIComponent(path.slice("/api/improvement/playbook/".length)) : null;
      if (method === "GET") return json(res, 200, { bullets: store.playbook() });
      if (method === "POST" && !id) {
        if (!isRecord(body) || typeof body.text !== "string") return badBody();
        const bullet = makeBullet(body.text, {
          scope: body.scope === "company" || body.scope === "bot" ? body.scope : "global",
          ...(typeof body.scopeId === "string" ? { scopeId: body.scopeId } : {}),
          source: "owner",
          approved: body.approved === true,
        });
        const parsed = validatePlaybookBullet(bullet);
        if (!parsed.ok) return json(res, 400, { error: parsed.errors.join("; ") });
        const bullets = addBullet(store.playbook(), bullet);
        store.savePlaybook(bullets);
        return json(res, 200, { bullet, bullets });
      }
      if (method === "PATCH") {
        if (!isRecord(body)) return badBody();
        const targetId = id ?? (typeof body.id === "string" ? body.id : null);
        if (!targetId) return json(res, 400, { error: "id required" });
        let bullets = store.playbook();
        if (!bullets.some((b) => b.id === targetId)) return json(res, 404, { error: "bullet not found" });
        if (body.feedback === "helpful" || body.feedback === "harmful") {
          bullets = recordBulletFeedback(bullets, targetId, body.feedback) ?? bullets;
        }
        bullets = bullets.map((b) => {
          if (b.id !== targetId) return b;
          const next = { ...b, updatedAt: Date.now() };
          if (typeof body.text === "string") next.text = body.text;
          if (typeof body.approved === "boolean") next.approved = body.approved;
          return next;
        });
        const changed = bullets.find((b) => b.id === targetId);
        if (changed) {
          const parsed = validatePlaybookBullet(changed);
          if (!parsed.ok) return json(res, 400, { error: parsed.errors.join("; ") });
        }
        bullets = curateBullets(bullets);
        store.savePlaybook(bullets);
        return json(res, 200, { bullets });
      }
      if (method === "DELETE") {
        const targetId = id;
        if (!targetId) return json(res, 400, { error: "id required in path" });
        const bullets = store.playbook().filter((b) => b.id !== targetId);
        store.savePlaybook(bullets);
        return json(res, 200, { bullets });
      }
      return json(res, 405, { error: "method not allowed" });
    }

    if (path === "/api/improvement/reflect") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const fresh = reflectOnEvents(store.readEvents(), store.playbook());
      const existing = store.proposals();
      const pendingTexts = new Set(existing.filter((p) => p.status === "pending").map((p) => p.bullet?.text));
      const added = fresh.filter((p) => !pendingTexts.has(p.bullet?.text));
      store.saveProposals([...existing, ...added]);
      return json(res, 200, { proposals: added, total: existing.length + added.length });
    }

    if (path === "/api/improvement/proposals") {
      if (method === "GET") return json(res, 200, { proposals: store.proposals() });
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (!isRecord(body)) return badBody();
      // Owner-submitted proposal (e.g. a UI tweak); still eval-gated at approval.
      const proposal: ImprovementProposal = {
        id: typeof body.id === "string" ? body.id : `owner-${Date.now()}`,
        kind: body.kind === "config" || body.kind === "ui" ? body.kind : "playbook",
        status: "pending",
        createdAt: Date.now(),
        source: "owner",
        ...(typeof body.rationale === "string" ? { rationale: body.rationale } : {}),
        ...(isRecord(body.ui) ? { ui: body.ui as ImprovementProposal["ui"] } : {}),
        ...(isRecord(body.bundle) ? { bundle: body.bundle as unknown as ConfigBundle } : {}),
        ...(isRecord(body.bullet) ? { bullet: body.bullet as unknown as ImprovementProposal["bullet"] } : {}),
      };
      if (proposal.ui) {
        const parsed = validateConfigUi(proposal.ui);
        if (!parsed.ok) return json(res, 400, { error: parsed.errors.join("; ") });
      }
      store.saveProposals([...store.proposals(), proposal]);
      return json(res, 200, { proposal });
    }

    const proposalAction = /^\/api\/improvement\/proposals\/([^/]+)\/(approve|reject)$/.exec(path);
    if (proposalAction) {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const [, rawId, action] = proposalAction;
      const id = decodeURIComponent(rawId!);
      const proposals = store.proposals();
      const proposal = proposals.find((p) => p.id === id);
      if (!proposal) return json(res, 404, { error: "proposal not found" });
      if (proposal.status !== "pending") return json(res, 409, { error: `proposal already ${proposal.status}` });
      if (action === "reject") {
        proposal.status = "rejected";
        store.saveProposals(proposals);
        return json(res, 200, { proposal });
      }
      const evalResult = evaluateProposal(proposal);
      proposal.eval = { ...evalResult, at: Date.now() };
      if (!evalResult.pass) {
        store.saveProposals(proposals);
        return json(res, 422, { error: "eval gate failed", reasons: evalResult.reasons, proposal });
      }
      const applied = applyProposal(proposal);
      if (!applied.ok) return json(res, 400, { error: applied.error });
      proposal.status = "approved";
      store.saveProposals(proposals);
      return json(res, 200, { proposal, config: store.currentConfig(), bullets: store.playbook() });
    }

    if (path === "/api/improvement/config") {
      if (method !== "GET") return json(res, 405, { error: "method not allowed" });
      const config = store.currentConfig();
      return json(res, 200, {
        config,
        ui: config?.ui ?? {},
        flags: config?.flags ?? {},
        lastKnownGoodVersion: store.lastKnownGoodConfig()?.bundleVersion ?? null,
        settings: store.settings(),
      });
    }

    if (path === "/api/improvement/config/poll") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const result = await poller.pollNow();
      return json(res, result.status === "error" ? 502 : 200, { result, config: store.currentConfig() });
    }

    if (path === "/api/improvement/config/rollback") {
      if (method !== "POST") return json(res, 405, { error: "method not allowed" });
      const config = store.rollbackConfig();
      if (!config) return json(res, 409, { error: "no last-known-good bundle to roll back to" });
      return json(res, 200, { config, ui: config.ui ?? {} });
    }

    return json(res, 404, { error: "not found" });
  };

  return {
    routes,
    store,
    start() {
      if (store.settings().configUrl || env.SANREMES_RSI_CONFIG_URL) poller.start();
    },
    stop() {
      poller.stop();
    },
  };
}
