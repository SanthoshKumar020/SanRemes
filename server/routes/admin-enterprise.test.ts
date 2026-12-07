import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { createAdminSettingsStore } from "../admin-settings.ts";
import type { AppConfig } from "../config.ts";
import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { dispatchRoutes } from "./table.ts";
import { createAdminEnterpriseRoutes } from "./admin-enterprise.ts";

const servers: Server[] = [];
const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

const authFor = (teamRole: "owner" | "admin" | "member" | undefined, adminScope = true): RequestAuth => ({
  kind: "session",
  session: {
    id: "s1", label: "Person", email: "owner@example.test", createdAt: 0, expiresAt: 1,
    scopes: adminScope ? ["admin", "client"] : ["client"],
    ...(teamRole ? { teamRole } : {}),
  },
  via: "cookie",
  scopes: adminScope ? ["admin", "client"] : ["client"],
} as unknown as RequestAuth);

async function serve(role: "owner" | "admin" | "member" | undefined, initial: Partial<AppConfig> = {}, imageBackends?: Record<string, unknown>) {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-admin-routes-"));
  scratch.push(dataDir);
  let cfg: AppConfig = { ...initial } as AppConfig;
  const saved: unknown[] = [];
  const routes = [createAdminEnterpriseRoutes({
    dataDir,
    config: () => cfg,
    save: (patch) => {
      saved.push(patch);
      cfg = { ...cfg, ...patch } as AppConfig;
    },
    settings: createAdminSettingsStore(dataDir),
    env: {},
    ...(imageBackends ? { imageBackends: imageBackends as never } : {}),
  })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = authFor(role);
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${base}${path}`, init);
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  return { call, saved, dataDir };
}

const put = (body: unknown) => ({ method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("admin enterprise routes", () => {
  it("reports the caller's role and capabilities", async () => {
    const { call } = await serve("admin");
    const got = await call("/api/admin/capabilities");
    expect(got.status).toBe(200);
    expect(got.body).toEqual({ role: "admin", capabilities: ["audit.read", "audit.export"] });
    const member = await serve("member");
    expect((await member.call("/api/admin/capabilities")).body).toEqual({ role: "member", capabilities: [] });
  });

  it("lets the owner change retention and refuses the admin, with the strict ratchet", async () => {
    const { call, saved } = await serve("owner", { decisions: { retentionDays: 180 }, memoryJournal: { retentionDays: 180 } });
    const state = await call("/api/admin/retention");
    expect(state.status).toBe(200);
    expect((state.body.decisions as { days: number; source: string }).days).toBe(180);
    expect((state.body.usage as { days: number | null }).days).toBe(null);
    const changed = await call("/api/admin/retention", put({ decisionsDays: 365, usageDays: 365 }));
    expect(changed.status).toBe(200);
    expect(saved).toHaveLength(1);
    expect((changed.body.changed as string[]).sort()).toEqual(["decisions", "usage"]);
    expect((changed.body.restartNeededFor as string[])).toEqual(["decisions"]);

    const admin = await serve("admin");
    expect((await admin.call("/api/admin/retention", put({ decisionsDays: 90 }))).status).toBe(403);
    expect((await admin.call("/api/admin/retention")).status).toBe(200);

    const strict = await serve("owner", { decisions: { retentionDays: 365 } });
    expect((await strict.call("/api/admin/compliance", put({ auditStrict: true })))).toMatchObject({ status: 200 });
    const lowered = await strict.call("/api/admin/retention", put({ decisionsDays: 90 }));
    expect(lowered.status).toBe(400);
    const raised = await strict.call("/api/admin/retention", put({ decisionsDays: 730 }));
    expect(raised.status).toBe(200);
  });

  it("refuses a retention change the environment already sets", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-admin-routes-env-"));
    scratch.push(dataDir);
    const routes = [createAdminEnterpriseRoutes({
      dataDir,
      config: () => ({ decisions: { retentionDays: 180 } }) as AppConfig,
      save: () => { throw new Error("must not save"); },
      settings: createAdminSettingsStore(dataDir),
      env: { SANREMES_DECISION_RETENTION_DAYS: "90" },
    })];
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth: authFor("owner"), json, readBody })) json(res, 404, {});
    });
    servers.push(server);
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const response = await fetch(`${base}/api/admin/retention`, put({ decisionsDays: 365 }));
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toContain("SANREMES_DECISION_RETENTION_DAYS");
  });

  it("toggles compliance mode and Motion, and the local provider renders when ffmpeg is present", async () => {
    const { call } = await serve("owner");
    expect((await call("/api/admin/compliance")).body).toMatchObject({ auditStrict: false, adminActionsThisMonth: 0, botApiAllowlistCount: 0 });
    expect((await call("/api/admin/compliance")).body).toHaveProperty("retention");
    expect((await call("/api/admin/compliance")).body).toHaveProperty("motion");
    expect((await call("/api/admin/motion")).body).toMatchObject({ paidEnabled: false, provider: "local", ready: true });
    const gen = await call("/api/admin/motion/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "a harbour" }) });
    expect(gen.status).toBe(200);
    expect((gen.body as { provider: string }).provider).toBe("local");
    expect(existsSync((gen.body as { file: string }).file)).toBe(true);
    const on = await call("/api/admin/motion", put({ paidEnabled: true }));
    expect(on.status).toBe(200);
    expect((on.body as { ready: boolean }).ready).toBe(true);
    const pickedOff = await call("/api/admin/motion/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "a harbour", provider: "hyperframes" }) });
    expect(pickedOff.status).toBe(200);
    expect((pickedOff.body as { provider: string }).provider).toBe("local");
    expect((pickedOff.body as { hyperframesReason?: string }).hyperframesReason).toContain("not installed");
    expect(existsSync((pickedOff.body as { file: string }).file)).toBe(true);
    const off = await call("/api/admin/motion", put({ paidEnabled: false }));
    expect(off.status).toBe(200);
    const pickedGated = await call("/api/admin/motion/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "a harbour", provider: "hyperframes" }) });
    expect(pickedGated.status).toBe(409);
    expect(((pickedGated.body as { error: string }).error)).toContain("Motion is off");
    const member = await serve("member");
    expect((await member.call("/api/admin/motion", put({ paidEnabled: false })))).toMatchObject({ status: 403 });
    expect((await member.call("/api/admin/compliance")).status).toBe(403);
  });

  it("manages the Bot API allowlist and reports consolidated settings", async () => {
    const { call } = await serve("owner");
    expect((await call("/api/admin/bot-api-allowlist")).body).toEqual({ allowlist: [] });
    const bad = await call("/api/admin/bot-api-allowlist", put({ allowlist: ["not-an-ip"] }));
    expect(bad.status).toBe(400);
    const saved = await call("/api/admin/bot-api-allowlist", put({ allowlist: ["203.0.113.5", "198.51.100.0/24"] }));
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ allowlist: ["203.0.113.5", "198.51.100.0/24"] });
    expect((await call("/api/admin/bot-api-allowlist")).body).toEqual({ allowlist: ["203.0.113.5", "198.51.100.0/24"] });
    const settings = await call("/api/admin/settings");
    expect(settings.status).toBe(200);
    expect(settings.body).toMatchObject({ auditStrict: false, botApiAllowlist: ["203.0.113.5", "198.51.100.0/24"] });
    expect(settings.body).toHaveProperty("retention");
    expect(settings.body).toHaveProperty("motion");
    const member = await serve("member");
    expect((await member.call("/api/admin/bot-api-allowlist", put({ allowlist: [] })))).toMatchObject({ status: 403 });
    expect((await member.call("/api/admin/settings")).status).toBe(403);
  });

  it("reports image status with engines and models, and refuses generation without a downloaded model", async () => {
    const { call } = await serve("owner");
    const state = await call("/api/admin/image");
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({ engine: "auto", selected: null });
    expect((state.body as { models: unknown[] }).models.length).toBe(6);
    expect((state.body as { engines: Record<string, { available: boolean }> }).engines.sdcpp.available).toBe(false);
    const gen = await call("/api/admin/image/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "a red bicycle" }) });
    expect(gen.status).toBe(409);
    expect((gen.body as { needsDownload: boolean }).needsDownload).toBe(true);
    expect((gen.body as { model: { id: string } }).model.id).toBe("sdxs-512-gguf");
    expect((gen.body as { downloadUrl: string }).downloadUrl).toContain("huggingface.co");
    const member = await serve("member");
    expect((await member.call("/api/admin/image")).status).toBe(403);
    expect((await member.call("/api/admin/image/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "x" }) })).status).toBe(403);
  });

  it("saves the image engine override and generates through an injected backend", async () => {
    const { writeFileSync, mkdirSync } = await import("node:fs");
    const fakeDir = mkdtempSync(join(tmpdir(), "sanremes-image-fake-"));
    scratch.push(fakeDir);
    const fakeFile = join(fakeDir, "fake.png");
    const fakeBackends = {
      sdcpp: {
        id: "sdcpp",
        label: "fake sdcpp",
        status: () => ({ available: true, reason: "" }),
        generate: async (options: { width: number; height: number; steps: number; seed: number; modelId: string }) => {
          writeFileSync(fakeFile, "fake-png");
          return { ok: true as const, file: fakeFile, engine: "sdcpp" as const, model: options.modelId, ms: 5, width: options.width, height: options.height, steps: options.steps, seed: options.seed };
        },
      },
      "fastsd-cpu": { id: "fastsd-cpu", label: "fake fastsd", status: () => ({ available: false, reason: "off" }), generate: async () => ({ ok: false as const, reason: "off", engine: "fastsd-cpu" as const }) },
      diffusers: { id: "diffusers", label: "fake diffusers", status: () => ({ available: false, reason: "off" }), generate: async () => ({ ok: false as const, reason: "off", engine: "diffusers" as const }) },
    };
    const { call, dataDir } = await serve("owner", {}, fakeBackends);
    mkdirSync(join(dataDir, "image", "models"), { recursive: true });
    writeFileSync(join(dataDir, "image", "models", "sdxs-512-tinySDdistilled_Q8_0.gguf"), "fake-model");
    const saved = await call("/api/admin/image", put({ engine: "sdcpp" }));
    expect(saved.status).toBe(200);
    expect((saved.body as { engine: string }).engine).toBe("sdcpp");
    const gen = await call("/api/admin/image/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: "a red bicycle" }) });
    expect(gen.status).toBe(200);
    expect(gen.body).toMatchObject({ engine: "sdcpp", model: "sdxs-512-gguf", width: 512, height: 512, steps: 1, seed: 42 });
    expect(existsSync((gen.body as { file: string }).file)).toBe(true);
    const empty = await call("/api/admin/image", put({}));
    expect(empty.status).toBe(400);
    const settings = await call("/api/admin/settings");
    expect(settings.body).toHaveProperty("image");
  });

  it("edits a generated image through the admin route", async () => {
    const { call, dataDir } = await serve("owner");
    mkdirSync(join(dataDir, "image"), { recursive: true });
    const source = join(dataDir, "image", "photo.png");
    execFileSync("python3", ["-c", `from PIL import Image\nImage.new('RGB', (64, 48), (200, 30, 30)).save(r'${source}')`], { encoding: "utf8" });
    const edit = await call("/api/admin/image/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: "photo.png", ops: [{ op: "crop", x: 0, y: 0, width: 32, height: 24 }, { op: "filter", name: "noir" }] }) });
    expect(edit.status).toBe(200);
    expect(edit.body).toMatchObject({ file: "photo-edited.png", width: 32, height: 24 });
    expect(existsSync(join(dataDir, "image", "photo-edited.png"))).toBe(true);
    const missing = await call("/api/admin/image/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: "gone.png", ops: [{ op: "grayscale" }] }) });
    expect(missing.status).toBe(404);
    const bad = await call("/api/admin/image/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: "photo.png", ops: [{ op: "liquify" }] }) });
    expect(bad.status).toBe(400);
    const escape = await call("/api/admin/image/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: "../photo.png", ops: [{ op: "grayscale" }] }) });
    expect(escape.status).toBe(400);
    const member = await serve("member");
    expect((await member.call("/api/admin/image/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file: "photo.png", ops: [{ op: "grayscale" }] }) })).status).toBe(403);
  });
});
