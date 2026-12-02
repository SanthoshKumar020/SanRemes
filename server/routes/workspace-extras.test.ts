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
import { sha256Hex } from "../workspace/roots.ts";
import { createWorkspaceRoutes } from "./workspace.ts";
import { PASS, type RouteContext } from "./table.ts";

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
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-ws-extras-"));
  const root = mkdtempSync(join(tmpdir(), "sanremes-ws-extras-root-"));
  mkdirSync(join(root, "repo"));
  writeFileSync(join(root, "repo", "app.ts"), "const x = 1;\n");
  writeFileSync(join(root, "repo", "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
  const companyStore = new CompanyStore({ dataDir, now: () => 1000 });
  const proposals = new WorkspaceProposalStore({ dataDir, now: () => 1000 });
  let clock = 1000;
  const activity = new WorkspaceActivityStore({ dataDir, now: () => ++clock });
  const comments = new WorkspaceCommentStore({ dataDir, now: () => 1000 });
  const created = companyStore.create({ goal: "ship a booking app", packId: "software", proposal });
  if ("error" in created) throw new Error(created.error);
  companyStore.accept(created.id);
  const active = companyStore.activate(created.id, { groupId: "g1", bots: [{ role: "Coordinator", botId: "b1" }] });
  if ("error" in active) throw new Error(active.error);
  companyStore.update(created.id, { workspaceRoot: root });
  const messages: Array<Record<string, unknown>> = [];
  const decisions: Array<Omit<DecisionRow, "at">> = [];
  const store = {
    appendMessage: (_threadId: string, message: Record<string, unknown>) => {
      const full = { id: `m${messages.length + 1}`, at: 1000, ...message };
      messages.push(full);
      return full as never;
    },
    bot: (id: string) => (id === "b1" ? { id: "b1", name: "Coordinator", color: "#123456" } : undefined) as never,
    group: (id: string) => (id === "g1" ? { id: "g1", threadId: "t1" } : undefined) as never,
  };
  const handler = createWorkspaceRoutes({
    companyStore, proposals, activity, comments, store,
    language: () => undefined,
    decide: (row) => { decisions.push(row); },
    notify: () => {},
    decisions: () => [],
  });
  const call = async (path: string, method: string, body?: unknown) => {
    const sent: Array<{ status: number; body: unknown }> = [];
    const out = await handler({
      req: { headers: {} } as unknown as IncomingMessage,
      res: {} as ServerResponse,
      url: new URL(`http://localhost${path}`),
      path: path.split("?")[0]!,
      method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth,
      json: ((_res: ServerResponse, status: number, response: unknown) => { sent.push({ status, body: response }); }) as RouteContext["json"],
      readBody: (async () => body) as RouteContext["readBody"],
    });
    return { out, sent };
  };
  return { dataDir, root, companyStore, proposals, activity, comments, messages, decisions, call, companyId: created.id };
}

describe("workspace extras routes", () => {
  it("reports git status for a non-repo folder, and 404 for no company", async () => {
    const fx = fixture();
    const status = await fx.call(`/api/companies/${fx.companyId}/workspace/git-status`, "GET");
    expect(status.sent[0]?.status).toBe(200);
    expect(status.sent[0]?.body).toEqual({ isRepo: false });
    const missing = await fx.call("/api/companies/no-such/workspace/git-status", "GET");
    expect(missing.sent[0]?.status).toBe(404);
  });

  it("runs a user command in the workspace and logs the gate decision", async () => {
    const fx = fixture();
    const run = await fx.call(`/api/companies/${fx.companyId}/workspace/run`, "POST", { command: "echo hi" });
    expect(run.sent[0]?.status).toBe(200);
    const body = run.sent[0]?.body as { exitCode: number; stdout: string; timedOut: boolean };
    expect(body.exitCode).toBe(0);
    expect(body.stdout).toBe("hi\n");
    expect(body.timedOut).toBe(false);
    expect(fx.decisions.at(-1)).toMatchObject({ tool: "shell", decision: "auto-approved", source: "governance" });
  });

  it("refuses an empty command", async () => {
    const fx = fixture();
    const empty = await fx.call(`/api/companies/${fx.companyId}/workspace/run`, "POST", { command: "  " });
    expect(empty.sent[0]?.status).toBe(400);
    const missing = await fx.call("/api/companies/no-such/workspace/run", "POST", { command: "echo hi" });
    expect(missing.sent[0]?.status).toBe(404);
  });

  it("runs the detected test command, and reports none when no runner exists", async () => {
    const fx = fixture();
    const run = await fx.call(`/api/companies/${fx.companyId}/workspace/test-run`, "POST", {});
    expect(run.sent[0]?.status).toBe(200);
    const body = run.sent[0]?.body as { command: string; result: { exitCode: number } };
    expect(body.command).toBe("npm test");
    expect(body.result.exitCode).toBe(0);
    const noRunner = fixture();
    writeFileSync(join(noRunner.root, "repo", "package.json"), JSON.stringify({ scripts: {} }));
    const none = await noRunner.call(`/api/companies/${noRunner.companyId}/workspace/test-run`, "POST", {});
    expect(none.sent[0]?.status).toBe(200);
    expect(none.sent[0]?.body).toEqual({ command: null, result: null });
  });

  it("records activity from views and runs, and lists it newest first", async () => {
    const fx = fixture();
    await fx.call(`/api/companies/${fx.companyId}/workspace/file?path=repo/app.ts`, "GET");
    await fx.call(`/api/companies/${fx.companyId}/workspace/run`, "POST", { command: "echo hi" });
    const listed = await fx.call(`/api/companies/${fx.companyId}/workspace/activity`, "GET");
    expect(listed.sent[0]?.status).toBe(200);
    const body = listed.sent[0]?.body as { events: Array<{ action: string; detail: string }> };
    expect(body.events.map((event) => event.action)).toEqual(["ran-command", "viewed"]);
    expect(body.events[1]?.detail).toBe("repo/app.ts");
  });

  it("adds a diff-line comment, posts it to the room, and lists it", async () => {
    const fx = fixture();
    const proposed = await fx.call(`/api/companies/${fx.companyId}/workspace/propose`, "POST", {
      files: [{ path: "repo/app.ts", expectedSha256: sha256Hex("const x = 1;\n"), newContent: "const x = 2;\n" }],
    });
    const proposedBody = proposed.sent[0]?.body as { proposalId: string };
    const { proposalId } = proposedBody;
    const added = await fx.call(`/api/companies/${fx.companyId}/workspace/comments`, "POST", {
      proposalId, path: "repo/app.ts", line: 1, text: "Why this value?",
    });
    expect(added.sent[0]?.status).toBe(201);
    const addedBody = added.sent[0]?.body as { comment: { author: string; text: string } };
    const comment = addedBody.comment;
    expect(comment.author).toBe("You");
    expect(comment.text).toBe("Why this value?");
    expect(fx.messages.at(-1)).toMatchObject({ role: "user", kind: "text" });
    expect((fx.messages.at(-1) as { text: string }).text).toContain("repo/app.ts line 1");
    const listed = await fx.call(`/api/companies/${fx.companyId}/workspace/comments?proposalId=${proposalId}`, "GET");
    expect(listed.sent[0]?.status).toBe(200);
    const listedBody = listed.sent[0]?.body as { comments: Array<{ line: number }> };
    expect(listedBody.comments).toHaveLength(1);
  });

  it("refuses comments on a path outside the root and on a missing proposal", async () => {
    const fx = fixture();
    const outside = await fx.call(`/api/companies/${fx.companyId}/workspace/comments`, "POST", {
      proposalId: "nope", path: "../escape.ts", line: 1, text: "hi",
    });
    expect(outside.sent[0]?.status).toBe(404);
    const proposed = await fx.call(`/api/companies/${fx.companyId}/workspace/propose`, "POST", {
      files: [{ path: "repo/app.ts", expectedSha256: sha256Hex("const x = 1;\n"), newContent: "const x = 2;\n" }],
    });
    const proposedBody = proposed.sent[0]?.body as { proposalId: string };
    const { proposalId } = proposedBody;
    const escaped = await fx.call(`/api/companies/${fx.companyId}/workspace/comments`, "POST", {
      proposalId, path: "../escape.ts", line: 1, text: "hi",
    });
    expect(escaped.sent[0]?.status).toBe(400);
    const badLine = await fx.call(`/api/companies/${fx.companyId}/workspace/comments`, "POST", {
      proposalId, path: "repo/app.ts", line: 0, text: "hi",
    });
    expect(badLine.sent[0]?.status).toBe(400);
  });

  it("returns PASS for an unrelated path", async () => {
    const fx = fixture();
    const { out } = await fx.call("/api/companies/x/other", "GET");
    expect(out).toBe(PASS);
  });
});
