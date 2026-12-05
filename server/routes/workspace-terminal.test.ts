import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import type { DecisionRow } from "../decision-log.ts";
import { CompanyStore } from "../company-store.ts";
import { WorkspaceActivityStore } from "../workspace/activity.ts";
import { WorkspaceCommentStore } from "../workspace/comments.ts";
import { WorkspaceProposalStore } from "../workspace/proposals.ts";
import { TerminalSessionManager } from "../workspace/terminal-session.ts";
import { createWorkspaceRoutes } from "./workspace.ts";
import type { RouteContext } from "./table.ts";

const proposal = {
  mission: "Run a software company to ship a booking app.",
  roles: [
    { role: "Coordinator", focus: "Owns the mission." },
    { role: "Developer", focus: "Writes the code." },
  ],
  tools: [{ slug: "github", label: "GitHub", required: true }],
  firstMilestone: "First working version in the room.",
};

function fixture() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-ws-terminal-"));
  const root = mkdtempSync(join(tmpdir(), "sanremes-ws-terminal-root-"));
  mkdirSync(join(root, "repo"));
  writeFileSync(join(root, "repo", "app.ts"), "const x = 1;\n");
  const companyStore = new CompanyStore({ dataDir, now: () => 1000 });
  const proposals = new WorkspaceProposalStore({ dataDir, now: () => 1000 });
  const activity = new WorkspaceActivityStore({ dataDir, now: () => 1000 });
  const comments = new WorkspaceCommentStore({ dataDir, now: () => 1000 });
  const terminals = new TerminalSessionManager();
  const created = companyStore.create({ goal: "ship a booking app", packId: "software", proposal });
  if ("error" in created) throw new Error(created.error);
  companyStore.accept(created.id);
  const active = companyStore.activate(created.id, { groupId: "g1", bots: [{ role: "Coordinator", botId: "b1" }] });
  if ("error" in active) throw new Error(active.error);
  companyStore.update(created.id, { workspaceRoot: root });
  const decisions: Array<Omit<DecisionRow, "at">> = [];
  const store = {
    appendMessage: () => undefined as never,
    bot: (id: string) => (id === "b1" ? { id: "b1", name: "Coordinator", color: "#123456" } : undefined) as never,
    group: (id: string) => (id === "g1" ? { id: "g1", threadId: "t1" } : undefined) as never,
  };
  const handler = createWorkspaceRoutes({
    companyStore, proposals, activity, comments, terminals, store,
    language: () => undefined,
    decide: (row) => { decisions.push(row); },
    notify: () => {},
  });
  const call = async (path: string, method: string, body?: unknown) => {
    const sent: Array<{ status: number; body: unknown }> = [];
    await handler({
      req: { headers: {} } as unknown as IncomingMessage,
      res: {} as ServerResponse,
      url: new URL(`http://localhost${path}`),
      path: path.split("?")[0]!,
      method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth,
      json: ((_res: ServerResponse, status: number, response: unknown) => { sent.push({ status, body: response }); }) as RouteContext["json"],
      readBody: (async () => body) as RouteContext["readBody"],
    });
    return { sent };
  };
  return { root, terminals, decisions, call, companyId: created.id };
}

const waitFor = async (check: () => boolean | Promise<boolean>, timeoutMs = 5000): Promise<boolean> => {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return check();
};

describe("workspace terminal routes", () => {
  it("opens a session, echoes typed input, and stops it", async () => {
    const fx = fixture();
    const started = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/start`, "POST", {});
    expect(started.sent[0]?.status).toBe(200);
    const session = started.sent[0]?.body as { sessionId: string; cwd: string; running: boolean };
    expect(session.running).toBe(true);
    expect(session.cwd).toBe(join(fx.root, "repo"));
    const again = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/start`, "POST", {});
    expect((again.sent[0]?.body as { sessionId: string } | undefined)?.sessionId).toBe(session.sessionId);
    const typed = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/input`, "POST", { sessionId: session.sessionId, text: "echo terminal-route-hi\n" });
    expect(typed.sent[0]?.status).toBe(200);
    const seen = await waitFor(async () => {
      const out = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/output?sessionId=${session.sessionId}&after=0`, "GET");
      const body = out.sent[0]?.body as { chunks?: Array<{ text: string }> };
      return (body.chunks ?? []).some((chunk) => chunk.text.includes("terminal-route-hi"));
    });
    expect(seen).toBe(true);
    const stopped = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/stop`, "POST", { sessionId: session.sessionId });
    expect(stopped.sent[0]?.body).toEqual({ stopped: true });
    const out = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/output?sessionId=${session.sessionId}&after=0`, "GET");
    expect((out.sent[0]?.body as { running: boolean } | undefined)?.running).toBe(false);
  });

  it("refuses input and output for an unknown session", async () => {
    const fx = fixture();
    const typed = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/input`, "POST", { sessionId: "nope", text: "echo hi\n" });
    expect(typed.sent[0]?.status).toBe(404);
    const out = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/output?sessionId=nope&after=0`, "GET");
    expect(out.sent[0]?.status).toBe(404);
  });

  it("refuses an empty command and an oversized one", async () => {
    const fx = fixture();
    const started = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/start`, "POST", {});
    const session = started.sent[0]?.body as { sessionId: string };
    const empty = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/input`, "POST", { sessionId: session.sessionId, text: "" });
    expect(empty.sent[0]?.status).toBe(400);
    const big = await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/input`, "POST", { sessionId: session.sessionId, text: "x".repeat(2001) });
    expect(big.sent[0]?.status).toBe(400);
    await fx.call(`/api/companies/${fx.companyId}/workspace/terminal/stop`, "POST", { sessionId: session.sessionId });
  });

  it("refuses to start when the company has no folder bound", async () => {
    const fx = fixture();
    fx.call(`/api/companies/${fx.companyId}/workspace/terminal/start`, "POST", {});
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-ws-terminal-noroot-"));
    const companyStore = new CompanyStore({ dataDir, now: () => 1000 });
    const created = companyStore.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error(created.error);
    const handler = createWorkspaceRoutes({
      companyStore,
      proposals: new WorkspaceProposalStore({ dataDir, now: () => 1000 }),
      activity: new WorkspaceActivityStore({ dataDir, now: () => 1000 }),
      comments: new WorkspaceCommentStore({ dataDir, now: () => 1000 }),
      terminals: new TerminalSessionManager(),
      store: {
        appendMessage: () => undefined as never,
        bot: () => undefined as never,
        group: () => undefined as never,
      },
      language: () => undefined,
      decide: () => {},
      notify: () => {},
    });
    const sent: Array<{ status: number; body: unknown }> = [];
    await handler({
      req: { headers: {} } as unknown as IncomingMessage,
      res: {} as ServerResponse,
      url: new URL(`http://localhost/api/companies/${created.id}/workspace/terminal/start`),
      path: `/api/companies/${created.id}/workspace/terminal/start`,
      method: "POST",
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth,
      json: ((_res: ServerResponse, status: number, response: unknown) => { sent.push({ status, body: response }); }) as RouteContext["json"],
      readBody: (async () => ({})) as RouteContext["readBody"],
    });
    expect(sent[0]?.status).toBe(400);
  });
});
