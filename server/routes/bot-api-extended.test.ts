// The owner-key aliases on the webhook receiver, driven over real HTTP
// against a real store. Routes that replay desktop handlers only present in
// the full server (bots, memory, jobs, usage, connectors, frames) are covered
// by bot-api-extended.e2e.test.ts instead.
import { createServer, type Server } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "../config.ts";
import { CompanyStore } from "../company-store.ts";
import { closeMessageDb } from "../message-db.ts";
import { RecipeStore } from "../saved-steps/store.ts";
import { Store } from "../store.ts";
import { workspaceDir } from "../workspace.ts";
import { WorkspaceActivityStore } from "../workspace/activity.ts";
import { WorkspaceCommentStore } from "../workspace/comments.ts";
import { WorkspaceProposalStore } from "../workspace/proposals.ts";
import { TerminalSessionManager } from "../workspace/terminal-session.ts";
import { createBotApiExtendedDoor } from "./bot-api-extended.ts";
import { createCompanyRoutes } from "./company.ts";
import { PASS, ROUTES, type RouteHandler } from "./table.ts";
import { createWorkspaceRoutes } from "./workspace.ts";

beforeEach(() => {
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
});

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("Bot API extended door", () => {
  let server: Server;
  let port: number;
  let botId: string;
  let threadId: string;

  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
    return { status: response.status, body: parsed as any, text };
  };

  beforeEach(async () => {
    const store = new Store(() => ({ instanceId: "claude", model: "claude-sonnet-5" }));
    const bot = store.createBot({ name: "Atlas" });
    botId = bot.id;
    threadId = bot.threadId;
    store.appendMessage(threadId, {
      role: "bot",
      kind: "options",
      at: Date.now() - 60_000,
      card: { title: "Run this?", subtitle: "rm -rf /tmp/x", options: ["Allow", "Deny"], requestType: "permission", tool: "Bash", requestId: "req-1" },
    });
    const door = createBotApiExtendedDoor({
      store,
      vision: {
        describeImage: async () => ({ ok: false, reason: "no model" }),
        downloadModel: async () => ({ ok: true, path: "/models/smolvlm2", bytes: 363085824, already: true }),
        smolVlm2Status: () => ({ available: false, reason: "no model", python: null, modelPath: "/models/smolvlm2", runnerPath: "/runner" }),
      },
    });
    server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!await door(req, res, url)) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "not here" }));
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as { port: number }).port;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("lists unanswered approvals and refuses a bad behavior or a gone card", async () => {
    const listed = await call("GET", `/hooks/api/bots/${botId}/approvals`);
    expect(listed.status).toBe(200);
    expect(listed.body.approvals).toEqual([expect.objectContaining({
      threadId, requestId: "req-1", botId, botName: "Atlas",
      title: "Run this?", subtitle: "rm -rf /tmp/x", tool: "Bash", requestType: "permission", options: ["Allow", "Deny"],
    })]);
    expect((await call("GET", "/hooks/api/bots/no-such-bot/approvals")).status).toBe(404);
    expect((await call("POST", `/hooks/api/bots/${botId}/approvals/req-1`, { behavior: "maybe" })).status).toBe(400);
    expect((await call("POST", `/hooks/api/bots/${botId}/approvals/nope`, { behavior: "allow" })).status).toBe(404);
    // Answering the card replays the desktop respond route, which only the
    // full server registers; bot-api-extended.e2e.test.ts covers the 200
    // (and the settled card's 200 with outcome "unavailable").
  });

  it("validates a System attach before replaying it", async () => {
    expect((await call("POST", `/hooks/api/bots/${botId}/systems/attach`, {})).status).toBe(400);
    expect((await call("POST", "/hooks/api/bots/no-such-bot/systems/attach", { systemId: null })).status).toBe(404);
    // The attach itself replays the desktop systems route, which only the
    // full server registers; bot-api-extended.e2e.test.ts covers the 200.
  });

  it("answers needs-you for the bot, with its pending card appended", async () => {
    const needs = await call("GET", `/hooks/api/bots/${botId}/needs-you`);
    expect(needs.status).toBe(200);
    const questions = (needs.body.items as Array<{ kind: string; threadId: string }>).filter((item) => item.kind === "question");
    expect(questions.some((item) => item.threadId === threadId)).toBe(true);
    expect((await call("GET", "/hooks/api/bots/no-such-bot/needs-you")).status).toBe(404);
  });

  it("creates, lists and marks a goal done, per goal", async () => {
    const created = await call("POST", `/hooks/api/bots/${botId}/goals`, { title: "Ship the report" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ title: "Ship the report", status: "active" });
    const goalId = created.body.id as string;
    const done = await call("PATCH", `/hooks/api/bots/${botId}/goals/${goalId}`, { status: "done" });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ id: goalId, status: "done" });
    const listed = await call("GET", `/hooks/api/bots/${botId}/goals`);
    expect(listed.body.goals).toEqual([expect.objectContaining({ id: goalId, status: "done" })]);
    expect((await call("PATCH", `/hooks/api/bots/${botId}/goals/nope`, { status: "done" })).status).toBe(404);
    expect((await call("POST", `/hooks/api/bots/${botId}/goals`, {})).status).toBe(400);
  });

  it("serves image and motion status, and generated files by name", async () => {
    expect((await call("GET", `/hooks/api/bots/${botId}/images/status`)).status).toBe(200);
    expect((await call("GET", `/hooks/api/bots/${botId}/motion/status`)).status).toBe(200);
    mkdirSync(join(DATA_DIR, "image"), { recursive: true });
    writeFileSync(join(DATA_DIR, "image", "sdcpp-1.png"), Buffer.from(PNG_BASE64, "base64"));
    const downloaded = await call("GET", `/hooks/api/bots/${botId}/images/sdcpp-1.png`);
    expect(downloaded.status).toBe(200);
    expect(downloaded.text.length).toBeGreaterThan(0);
    expect((await call("GET", `/hooks/api/bots/${botId}/images/missing.png`)).status).toBe(404);
    expect((await call("GET", `/hooks/api/bots/${botId}/images/..%2F..%2Fsecret`)).status).toBe(404);
  });

  it("lists saved recipes and workspace artifacts, and serves a workspace file", async () => {
    const recipes = new RecipeStore({ folder: (id) => join(DATA_DIR, "bots", id) });
    const now = Date.now();
    recipes.save(botId, {
      id: "r1", key: "open notes", request: "open notes",
      steps: [{ tool: "launch_app", args: { name: "Notes" }, app: { name: "Notes" } }],
      createdAt: now, lastUsedAt: now,
    });
    const listed = await call("GET", `/hooks/api/bots/${botId}/saved-steps`);
    expect(listed.status).toBe(200);
    expect(listed.body.recipes).toEqual([expect.objectContaining({ id: "r1", name: "open notes" })]);
    mkdirSync(workspaceDir(botId), { recursive: true });
    writeFileSync(join(workspaceDir(botId), "notes.txt"), "hello");
    const artifacts = await call("GET", `/hooks/api/bots/${botId}/artifacts`);
    expect(artifacts.status).toBe(200);
    expect(artifacts.body.artifacts).toEqual([expect.objectContaining({
      name: "notes.txt", url: `/hooks/api/bots/${botId}/files/notes.txt`, mime: "text/plain; charset=utf-8", bytes: 5,
    })]);
    const file = await call("GET", `/hooks/api/bots/${botId}/files/notes.txt`);
    expect(file.status).toBe(200);
    expect(file.text).toBe("hello");
    expect((await call("GET", `/hooks/api/bots/${botId}/files/..%2Fgoals.json`)).status).toBe(400);
  });

  it("describes a picture, refuses a bad one, and reports the model download", async () => {
    const described = await call("POST", `/hooks/api/bots/${botId}/vision`, { imageBase64: PNG_BASE64, mime: "image/png" });
    expect(described.status).toBe(200);
    expect(described.body).toEqual({ ok: false, reason: "no model" });
    expect((await call("POST", `/hooks/api/bots/${botId}/vision`, { imageBase64: "!!!", mime: "image/png" })).status).toBe(400);
    expect((await call("POST", `/hooks/api/bots/${botId}/vision`, { imageBase64: PNG_BASE64, mime: "image/svg+xml" })).status).toBe(400);
    expect((await call("POST", `/hooks/api/bots/${botId}/vision`, { imageBase64: Buffer.alloc(11 * 1024 * 1024).toString("base64"), mime: "image/png" })).status).toBe(413);
    const downloaded = await call("POST", `/hooks/api/bots/${botId}/vision/download`, {});
    expect(downloaded.status).toBe(200);
    expect(downloaded.body).toEqual({ ok: true, already: true, bytes: 363085824 });
  });

  it("answers 404 for an unknown extended path and leaves other paths alone", async () => {
    expect((await call("GET", "/hooks/api/bots/nope")).status).toBe(404);
    expect((await call("GET", "/hooks/other")).status).toBe(404);
  });

  it("replays MCP list, per-bot list, enable/disable and activity to the desktop routes", async () => {
    // The real desktop handlers live in the full server (index.ts pushes
    // them into ROUTES); here a stand-in answers, so this test proves the
    // door's path matching, bot check, method and query pass-through.
    const seen: Array<{ path: string; method: string; body?: unknown; limit?: string | null }> = [];
    const standIn: RouteHandler = async ({ req, res, path, method, url, json, readBody }) => {
      if (method === "GET" && path === "/api/mcp/servers") {
        seen.push({ path, method });
        json(res, 200, { servers: [{ name: "fs", enabled: true }] });
        return;
      }
      const ofBot = /^\/api\/bots\/([\w-]+)\/mcp-servers$/.exec(path);
      if (method === "GET" && ofBot) {
        seen.push({ path, method });
        json(res, 200, { servers: [{ name: "fs", enabled: true, on: true }] });
        return;
      }
      const patch = /^\/api\/mcp\/servers\/([\w-]{1,128})$/.exec(path);
      if (method === "PATCH" && patch) {
        const body = await readBody(req);
        seen.push({ path, method, body });
        json(res, 200, { servers: [{ name: patch[1], enabled: (body as { enabled?: unknown }).enabled === true }] });
        return;
      }
      if (method === "GET" && path === "/api/admin-activity") {
        seen.push({ path, method, limit: url.searchParams.get("limit") });
        json(res, 200, { rows: [{ at: "2026-11-29T00:00:00Z", who: "owner", what: "bot.created" }] });
        return;
      }
      return PASS;
    };
    ROUTES.push(standIn);
    try {
      const list = await call("GET", "/hooks/api/mcp/servers");
      expect(list.status).toBe(200);
      expect(list.body).toEqual({ servers: [{ name: "fs", enabled: true }] });
      const perBot = await call("GET", `/hooks/api/bots/${botId}/mcp-servers`);
      expect(perBot.status).toBe(200);
      expect(perBot.body).toEqual({ servers: [{ name: "fs", enabled: true, on: true }] });
      expect((await call("GET", "/hooks/api/bots/no-such-bot/mcp-servers")).status).toBe(404);
      const patched = await call("PATCH", "/hooks/api/mcp/servers/fs", { enabled: false });
      expect(patched.status).toBe(200);
      expect(patched.body).toEqual({ servers: [{ name: "fs", enabled: false }] });
      expect((await call("PATCH", "/hooks/api/mcp/servers/bad%20name", { enabled: false })).status).toBe(404);
      const activity = await call("GET", "/hooks/api/activity?limit=5");
      expect(activity.status).toBe(200);
      expect(activity.body).toEqual({ rows: [{ at: "2026-11-29T00:00:00Z", who: "owner", what: "bot.created" }] });
      expect(seen.some((entry) => entry.path === "/api/admin-activity" && entry.limit === "5")).toBe(true);
    } finally {
      ROUTES.splice(ROUTES.indexOf(standIn), 1);
    }
  });

  describe("companies", () => {
    const companyProposal = {
      mission: "Run a software company to ship a booking app.",
      roles: [{ role: "Developer", focus: "Writes the code." }],
      tools: [{ slug: "github", label: "GitHub", required: true }],
      firstMilestone: "First working version in the room.",
    };

    /** The desktop company + workspace routes, wired to fresh stores: the
     * full server wires these in index.ts, and the door replays them. */
    const withCompanyRoutes = async <T>(run: (seed: {
      companyStore: CompanyStore;
      proposals: WorkspaceProposalStore;
      root: string;
    }) => Promise<T>): Promise<T> => {
      const dataDir = mkdtempSync(join(tmpdir(), "sanremes-door-companies-"));
      const root = mkdtempSync(join(tmpdir(), "sanremes-door-companies-root-"));
      writeFileSync(join(root, "app.ts"), "const x = 1;\n");
      const companyStore = new CompanyStore({ dataDir, now: () => 1000 });
      const proposals = new WorkspaceProposalStore({ dataDir, now: () => 1000 });
      const activity = new WorkspaceActivityStore({ dataDir, now: () => 1000 });
      const comments = new WorkspaceCommentStore({ dataDir, now: () => 1000 });
      const storeStub = {
        appendMessage: () => undefined as never,
        bot: (id: string) => (id === botId ? { id: botId, name: "Atlas", color: "#123456" } : undefined) as never,
        group: () => ({ id: "g1", threadId }) as never,
      };
      const pushed: RouteHandler[] = [
        createCompanyRoutes({ store: companyStore, groups: () => [{ id: "g1", threadId }] }),
        createWorkspaceRoutes({
          companyStore, proposals, activity, comments, terminals: new TerminalSessionManager(), store: storeStub,
          language: () => undefined, decide: () => {}, notify: () => {},
        }),
      ];
      ROUTES.push(...pushed);
      try {
        return await run({ companyStore, proposals, root });
      } finally {
        for (const route of pushed) ROUTES.splice(ROUTES.indexOf(route), 1);
      }
    };

    const seedCompany = (companyStore: CompanyStore, root: string, botOnRoster: boolean) => {
      const created = companyStore.create({ goal: "ship a booking app", packId: "software", proposal: companyProposal });
      if ("error" in created) throw new Error(created.error);
      companyStore.accept(created.id);
      const active = companyStore.activate(created.id, {
        groupId: "g1",
        bots: botOnRoster ? [{ role: "Developer", botId }] : [{ role: "Developer", botId: "someone-else" }],
      });
      if ("error" in active) throw new Error(active.error);
      companyStore.update(created.id, { workspaceRoot: root });
      return created.id;
    };

    it("lists only the companies whose roster carries the bot", async () => {
      await withCompanyRoutes(async ({ companyStore, root }) => {
        const mine = seedCompany(companyStore, root, true);
        seedCompany(companyStore, root, false);
        const listed = await call("GET", `/hooks/api/bots/${botId}/companies`);
        expect(listed.status).toBe(200);
        expect((listed.body.companies as Array<{ id: string }>).map((entry) => entry.id)).toEqual([mine]);
        expect((await call("GET", "/hooks/api/bots/no-such-bot/companies")).status).toBe(404);
      });
    });

    it("answers a workspace summary for the bot's company, and 404s otherwise", async () => {
      await withCompanyRoutes(async ({ companyStore, proposals, root }) => {
        const mine = seedCompany(companyStore, root, true);
        const other = seedCompany(companyStore, root, false);
        proposals.create({
          companyId: mine, threadId, botId, root,
          files: [{ path: "app.ts", expectedSha256: null, newContent: "const x = 2;\n" }],
        });
        const summary = await call("GET", `/hooks/api/bots/${botId}/companies/${mine}/workspace`);
        expect(summary.status).toBe(200);
        expect(summary.body.company).toMatchObject({ id: mine, name: expect.any(String), workspaceRoot: root });
        expect(summary.body.proposals).toHaveLength(1);
        expect(summary.body.proposals[0]).toMatchObject({ status: "pending", threadId, files: [{ path: "app.ts" }] });
        expect(summary.body.gitStatus).toMatchObject({ isRepo: false });
        expect(summary.body.activity).toEqual([]);
        expect((await call("GET", `/hooks/api/bots/${botId}/companies/${other}/workspace`)).status).toBe(404);
        expect((await call("GET", `/hooks/api/bots/${botId}/companies/no-such/workspace`)).status).toBe(404);
        expect((await call("GET", "/hooks/api/bots/no-such-bot/companies/x/workspace")).status).toBe(404);
      });
    });

    it("still answers when the company has no folder bound", async () => {
      await withCompanyRoutes(async ({ companyStore }) => {
        const created = companyStore.create({ goal: "ship a booking app", packId: "software", proposal: companyProposal });
        if ("error" in created) throw new Error(created.error);
        companyStore.accept(created.id);
        const active = companyStore.activate(created.id, { groupId: "g1", bots: [{ role: "Developer", botId }] });
        if ("error" in active) throw new Error(active.error);
        const summary = await call("GET", `/hooks/api/bots/${botId}/companies/${created.id}/workspace`);
        expect(summary.status).toBe(200);
        expect(summary.body.company.workspaceRoot).toBe(null);
        expect(summary.body.proposals).toEqual([]);
        expect(summary.body.gitStatus).toBe(null);
        expect(summary.body.activity).toEqual([]);
      });
    });
  });
});
