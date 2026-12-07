// The admin surface for the enterprise tail: who may do what (server/team-capabilities.ts), retention policies,
// compliance-mode settings, the Bot API IP allowlist and the Motion paid toggle, plus one consolidated settings read
// and the compliance data (retention state, admin-action counts, Motion and allowlist state). Settings changes are
// owner-only; reading the audit posture is owner or admin. Retention changes are saved to config.json like every
// other setting; the decision-log and memory-journal prunes read the live config, so those two apply at the next
// restart, while usage retention is read fresh on each daily sweep. Image generation lives here too: its status,
// engine override and model downloads, plus editing a generated image, under the image.change capability.
import { z } from "zod";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { appendAdminAction, countAdminActions, type AdminActionRow } from "../admin-activity.ts";
import { createAdminSettingsStore, type AdminSettingsStore } from "../admin-settings.ts";
import { parseAllowlist } from "../bot-api-allowlist.ts";
import { DATA_DIR, loadConfig, saveConfig, threadEventLogRetentionDays, type AppConfig } from "../config.ts";
import { resolveRetentionDays, type DecisionActor } from "../decision-log.ts";
import { detectHardware, type HardwareInfo } from "../image/hardware.ts";
import { createImageSettingsStore } from "../image/config.ts";
import { defaultEditedName, editImageFile, normalizeEditOps, resolveEditFile } from "../image/edit.ts";
import { createImageBackends, generateImage, imageStatus, normalizeImageOptions, resolveImageModelDir, type ImageBackend, type ImageEngineId } from "../image/image.ts";
import { DEFAULT_IMAGE_MODELS, downloadImageModel, findImageModel, modelDownloadUrl, resolveModelPath } from "../image/models.ts";
import { resolveMemoryJournalRetention } from "../memory-journal.ts";
import { generateMotion, createStubMotionProvider, motionStatus } from "../motion.ts";
import { createHyperframesMotionProvider, hyperframesStatus } from "../motion-hyperframes.ts";
import { createLocalMotionProvider, localMotionStatus } from "../motion-local.ts";
import type { RequestAuth } from "../request-auth.ts";
import { capabilityRefusal, may, roleOf, teamCapabilities } from "../team-capabilities.ts";
import { resolveUsageRetentionDays } from "../usage-ledger.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface AdminEnterpriseRouteDeps {
  dataDir: string;
  config(): AppConfig;
  save(patch: Parameters<typeof saveConfig>[0]): void;
  settings: AdminSettingsStore;
  env?: NodeJS.ProcessEnv;
  imageBackends?: Record<ImageEngineId, ImageBackend>;
  imageHardware?: HardwareInfo;
}

const defaults = (): AdminEnterpriseRouteDeps => ({
  dataDir: DATA_DIR,
  config: loadConfig,
  save: (patch) => saveConfig(patch),
  settings: createAdminSettingsStore(DATA_DIR),
  env: process.env,
});

const retentionBody = z.object({
  decisionsDays: z.number().int().min(1).max(3650).nullable().optional(),
  memoryJournalDays: z.number().int().min(1).max(3650).nullable().optional(),
  usageDays: z.number().int().min(1).max(3650).nullable().optional(),
}).strict();
const complianceBody = z.object({ auditStrict: z.boolean() }).strict();
const allowlistBody = z.object({ allowlist: z.array(z.string()).max(1000) }).strict();
const motionBody = z.object({ paidEnabled: z.boolean() }).strict();
const generateBody = z.object({ prompt: z.string().min(1).max(20_000), provider: z.enum(["local", "hyperframes"]).optional() }).strict();
const imageSettingsBody = z.object({
  engine: z.enum(["auto", "sdcpp", "fastsd-cpu", "diffusers"]).optional(),
  modelDir: z.string().max(1000).optional(),
  sdcppPath: z.string().max(1000).optional(),
  pythonPath: z.string().max(1000).optional(),
}).strict();
const imageGenerateBody = z.object({
  prompt: z.string().min(1).max(2000),
  modelId: z.string().max(100).optional(),
  engine: z.enum(["auto", "sdcpp", "fastsd-cpu", "diffusers"]).optional(),
  width: z.number().int().min(256).max(1024).optional(),
  height: z.number().int().min(256).max(1024).optional(),
  steps: z.number().int().min(1).max(50).optional(),
  seed: z.number().int().optional(),
  cfgScale: z.number().min(0).max(20).optional(),
  negativePrompt: z.string().max(2000).optional(),
  download: z.boolean().optional(),
}).strict();
const imageEditBody = z.object({
  file: z.string().min(1).max(255),
  output: z.string().min(1).max(255).optional(),
  ops: z.array(z.unknown()).min(1).max(20),
}).strict();

const isJson = (req: { headers: Record<string, string | string[] | undefined> }): boolean =>
  String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase() === "application/json";

function actorOf(auth: RequestAuth): DecisionActor {
  if (auth.kind === "loopback") return { kind: "loopback" };
  const session = auth.session;
  return { kind: "session", sessionId: session.id, label: session.label, ...(session.email ? { email: session.email } : {}) };
}

export function createAdminEnterpriseRoutes(deps: AdminEnterpriseRouteDeps = defaults()): RouteHandler {
  const env = deps.env ?? process.env;
  const retentionState = () => {
    const cfg = deps.config();
    return {
      decisions: resolveRetentionDays(cfg.decisions?.retentionDays, "SANREMES_DECISION_RETENTION_DAYS", env),
      memoryJournal: resolveMemoryJournalRetention(cfg.memoryJournal?.retentionDays, env),
      usage: resolveUsageRetentionDays(cfg.usage?.retentionDays, env),
      threadEventLogs: { days: threadEventLogRetentionDays(cfg), source: "config" as const },
      strict: deps.settings.read().auditStrict,
    };
  };
  const record = (auth: RequestAuth, row: Omit<AdminActionRow, "at" | "actor">) =>
    appendAdminAction(deps.dataDir, { ...row, actor: actorOf(auth) });
  const motionState = (settings: ReturnType<typeof deps.settings.read>) => ({
    ...motionStatus(settings, localMotionStatus().available
      ? createLocalMotionProvider({ outDir: join(deps.dataDir, "motion") })
      : createStubMotionProvider()),
    hyperframes: hyperframesStatus(),
  });
  const imageSettingsStore = createImageSettingsStore(deps.dataDir);
  const imageState = () => {
    const settings = imageSettingsStore.read();
    const hardware = deps.imageHardware ?? detectHardware();
    const backends = deps.imageBackends ?? createImageBackends({ dataDir: deps.dataDir, settings, hardware });
    return {
      ...imageStatus(backends, hardware, resolveImageModelDir(deps.dataDir, settings), settings.engine),
      engine: settings.engine,
      models: DEFAULT_IMAGE_MODELS,
    };
  };
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path === "/api/admin/capabilities") {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      const role = roleOf(auth);
      return json(res, 200, { role, capabilities: role === null ? [] : teamCapabilities(role) });
    }
    if (path === "/api/admin/retention") {
      if (method === "GET") {
        if (!may(auth, "audit.read")) return json(res, 403, { error: capabilityRefusal(auth, "audit.read") });
        const state = retentionState();
        return json(res, 200, { ...state, restartNeededFor: ["decisions", "memoryJournal"] });
      }
      if (method !== "PUT") return json(res, 405, { error: "Use GET or PUT." });
      if (!may(auth, "retention.change")) return json(res, 403, { error: capabilityRefusal(auth, "retention.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = retentionBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send retention days (1–3650) or null to clear each one." });
      const body = parsed.data;
      if (body.decisionsDays === undefined && body.memoryJournalDays === undefined && body.usageDays === undefined) {
        return json(res, 400, { error: "Nothing to change." });
      }
      const state = retentionState();
      const changed: string[] = [];
      const patch: { decisions?: { retentionDays: number | null }; memoryJournal?: { retentionDays: number | null }; usage?: { retentionDays: number | null } } = {};
      const checks: Array<{ key: "decisionsDays" | "memoryJournalDays" | "usageDays"; section: "decisions" | "memoryJournal" | "usage"; current: number | null; source: string }> = [
        { key: "decisionsDays", section: "decisions", current: state.decisions.days, source: state.decisions.source },
        { key: "memoryJournalDays", section: "memoryJournal", current: state.memoryJournal.days, source: state.memoryJournal.source },
        { key: "usageDays", section: "usage", current: state.usage.days, source: state.usage.source },
      ];
      for (const check of checks) {
        const next = body[check.key];
        if (next === undefined) continue;
        if (check.source === "env") {
          const name = { decisions: "SANREMES_DECISION_RETENTION_DAYS", memoryJournal: "SANREMES_MEMORY_JOURNAL_RETENTION_DAYS", usage: "SANREMES_USAGE_RETENTION_DAYS" }[check.section];
          return json(res, 400, { error: `${name} is set in the environment; change it there.` });
        }
        if (next !== null && state.strict && next < (check.current ?? Number.POSITIVE_INFINITY)) {
          return json(res, 400, { error: "Strict mode is on: retention can only go up, never down. Switch strict mode off first." });
        }
        if (next === check.current) continue;
        patch[check.section] = { retentionDays: next };
        changed.push(check.section);
      }
      if (!changed.length) return json(res, 200, { ...retentionState(), restartNeededFor: ["decisions", "memoryJournal"], changed: [] });
      deps.save(patch as Parameters<typeof saveConfig>[0]);
      record(auth, { category: "config", action: "retention.update", changed });
      const restartNeededFor = changed.filter((section) => section === "decisions" || section === "memoryJournal");
      return json(res, 200, { ...retentionState(), restartNeededFor, changed });
    }
    if (path === "/api/admin/compliance") {
      if (method === "GET") {
        if (!may(auth, "audit.read")) return json(res, 403, { error: capabilityRefusal(auth, "audit.read") });
        const settings = deps.settings.read();
        return json(res, 200, {
          auditStrict: settings.auditStrict,
          retention: retentionState(),
          adminActionsThisMonth: countAdminActions(deps.dataDir),
          motion: motionState(settings),
          botApiAllowlistCount: settings.botApiAllowlist.length,
        });
      }
      if (method !== "PUT") return json(res, 405, { error: "Use GET or PUT." });
      if (!may(auth, "compliance.change")) return json(res, 403, { error: capabilityRefusal(auth, "compliance.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = complianceBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"auditStrict\": true | false}." });
      const saved = deps.settings.save({ auditStrict: parsed.data.auditStrict });
      record(auth, { category: "config", action: "compliance.update", changed: ["auditStrict"], after: { auditStrict: saved.auditStrict } });
      return json(res, 200, { auditStrict: saved.auditStrict });
    }
    if (path === "/api/admin/bot-api-allowlist") {
      if (method === "GET") {
        if (!may(auth, "audit.read")) return json(res, 403, { error: capabilityRefusal(auth, "audit.read") });
        return json(res, 200, { allowlist: deps.settings.read().botApiAllowlist });
      }
      if (method !== "PUT") return json(res, 405, { error: "Use GET or PUT." });
      if (!may(auth, "compliance.change")) return json(res, 403, { error: capabilityRefusal(auth, "compliance.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = allowlistBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"allowlist\": [\"203.0.113.5\", \"198.51.100.0/24\"]}." });
      const allowlist = parseAllowlist(parsed.data.allowlist);
      if (allowlist === null) return json(res, 400, { error: "Every entry must be an IP address or an IPv4 CIDR range." });
      const saved = deps.settings.save({ botApiAllowlist: allowlist });
      record(auth, { category: "bot-api", action: "bot-api.update", changed: ["botApiAllowlist"], after: { botApiAllowlist: saved.botApiAllowlist } });
      return json(res, 200, { allowlist: saved.botApiAllowlist });
    }
    if (path === "/api/admin/settings") {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      if (!may(auth, "audit.read")) return json(res, 403, { error: capabilityRefusal(auth, "audit.read") });
      const role = roleOf(auth);
      const settings = deps.settings.read();
      return json(res, 200, {
        role,
        capabilities: role === null ? [] : teamCapabilities(role),
        retention: retentionState(),
        auditStrict: settings.auditStrict,
        motion: motionState(settings),
        image: imageState(),
        botApiAllowlist: settings.botApiAllowlist,
      });
    }
    if (path === "/api/admin/motion") {
      if (method === "GET") {
        if (!may(auth, "audit.read")) return json(res, 403, { error: capabilityRefusal(auth, "audit.read") });
        const settings = deps.settings.read();
        return json(res, 200, motionState(settings));
      }
      if (method !== "PUT") return json(res, 405, { error: "Use GET or PUT." });
      if (!may(auth, "motion.change")) return json(res, 403, { error: capabilityRefusal(auth, "motion.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = motionBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"paidEnabled\": true | false}." });
      const saved = deps.settings.save({ motionPaid: parsed.data.paidEnabled });
      record(auth, { category: "config", action: "motion.update", changed: ["motionPaid"], after: { motionPaid: saved.motionPaid } });
      return json(res, 200, motionState(saved));
    }
    if (path === "/api/admin/motion/generate") {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!may(auth, "motion.change")) return json(res, 403, { error: capabilityRefusal(auth, "motion.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = generateBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"prompt\": \"…\"}." });
      const settings = deps.settings.read();
      let hyperframesReason: string | undefined;
      if ((parsed.data.provider ?? "local") === "hyperframes") {
        const hyperframesProvider = createHyperframesMotionProvider({ outDir: join(deps.dataDir, "motion") });
        if (!settings.motionPaid) {
          const refused = await generateMotion(settings, parsed.data.prompt, hyperframesProvider);
          return json(res, 409, { error: refused.reason });
        }
        const status = hyperframesStatus();
        if (status.available) {
          const result = await generateMotion(settings, parsed.data.prompt, hyperframesProvider);
          if (result.ok) return json(res, 200, { file: result.file, provider: "hyperframes" });
          hyperframesReason = result.reason;
        } else {
          hyperframesReason = status.reason;
        }
      }
      if (localMotionStatus().available) {
        const result = await generateMotion(settings, parsed.data.prompt, createLocalMotionProvider({ outDir: join(deps.dataDir, "motion") }));
        if (result.ok) return json(res, 200, { file: result.file, provider: "local", ...(hyperframesReason ? { hyperframesReason } : {}) });
        return json(res, 500, { error: result.reason });
      }
      const result = await generateMotion(settings, parsed.data.prompt);
      if (!settings.motionPaid) return json(res, 409, { error: result.reason });
      return json(res, 501, { error: result.reason });
    }
    if (path === "/api/admin/image") {
      if (method === "GET") {
        if (!may(auth, "audit.read")) return json(res, 403, { error: capabilityRefusal(auth, "audit.read") });
        return json(res, 200, imageState());
      }
      if (method !== "PUT") return json(res, 405, { error: "Use GET or PUT." });
      if (!may(auth, "image.change")) return json(res, 403, { error: capabilityRefusal(auth, "image.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = imageSettingsBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"engine\": \"auto\" | \"sdcpp\" | \"fastsd-cpu\" | \"diffusers\"} and optional paths." });
      const body = parsed.data;
      if (body.engine === undefined && body.modelDir === undefined && body.sdcppPath === undefined && body.pythonPath === undefined) {
        return json(res, 400, { error: "Nothing to change." });
      }
      const changed: string[] = [];
      const patch: Partial<{ engine: "auto" | ImageEngineId; modelDir: string; sdcppPath: string; pythonPath: string }> = {};
      for (const key of ["engine", "modelDir", "sdcppPath", "pythonPath"] as const) {
        if (body[key] !== undefined) {
          patch[key] = body[key] as never;
          changed.push(key);
        }
      }
      imageSettingsStore.save(patch);
      record(auth, { category: "config", action: "image.update", changed });
      return json(res, 200, imageState());
    }
    if (path === "/api/admin/image/generate") {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!may(auth, "image.change")) return json(res, 403, { error: capabilityRefusal(auth, "image.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = imageGenerateBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"prompt\": \"…\"}." });
      const body = parsed.data;
      const settings = imageSettingsStore.read();
      const hardware = deps.imageHardware ?? detectHardware();
      const backends = deps.imageBackends ?? createImageBackends({ dataDir: deps.dataDir, settings, hardware });
      const normalized = normalizeImageOptions(body, hardware);
      if (!normalized.ok) return json(res, 400, { error: normalized.reason });
      const options = normalized.options;
      const model = findImageModel(options.modelId)!;
      const modelDir = resolveImageModelDir(deps.dataDir, settings);
      const modelPath = resolveModelPath(modelDir, model);
      if (!existsSync(modelPath)) {
        if (!body.download) {
          return json(res, 409, {
            error: `${model.label} is not downloaded yet. Send the same request with "download": true to download it first — models never download without asking.`,
            model: { id: model.id, label: model.label, repo: model.repo, file: model.file, licence: model.licence },
            downloadUrl: modelDownloadUrl(model),
            needsDownload: true,
          });
        }
        const downloaded = await downloadImageModel(model, modelDir);
        if (!downloaded.ok) return json(res, 502, { error: downloaded.reason });
      }
      const state = imageStatus(backends, hardware, modelDir, settings.engine);
      if (state.selected === null && (!options.engine || options.engine === "auto")) {
        return json(res, 409, { error: "No image engine is available on this machine. Install stable-diffusion.cpp first — see GET /api/admin/image for what is missing." });
      }
      const result = await generateImage(options, backends, hardware);
      if (!result.ok) return json(res, 500, { error: result.reason });
      return json(res, 200, { file: result.file, engine: result.engine, model: result.model, ms: result.ms, width: result.width, height: result.height, steps: result.steps, seed: result.seed });
    }
    if (path === "/api/admin/image/edit") {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!may(auth, "image.change")) return json(res, 403, { error: capabilityRefusal(auth, "image.change") });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = imageEditBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send {\"file\": \"name.png\", \"ops\": [...]} and an optional \"output\" name." });
      const body = parsed.data;
      const input = resolveEditFile(deps.dataDir, body.file);
      if (!input.ok) return json(res, 400, { error: input.reason });
      if (!existsSync(input.file)) return json(res, 404, { error: `${body.file} is not in the image folder.` });
      const outputName = body.output ?? defaultEditedName(body.file);
      const output = resolveEditFile(deps.dataDir, outputName);
      if (!output.ok) return json(res, 400, { error: output.reason });
      const ops = normalizeEditOps(body.ops);
      if (!ops.ok) return json(res, 400, { error: ops.reason });
      const settings = imageSettingsStore.read();
      const result = await editImageFile({ input: input.file, output: output.file, ops: ops.ops, python: settings.pythonPath || undefined });
      if (!result.ok) return json(res, 500, { error: result.reason });
      record(auth, { category: "config", action: "image.edit", changed: [body.file, outputName] });
      return json(res, 200, { file: outputName, width: result.width, height: result.height, ms: result.ms });
    }
    return PASS;
  };
}
