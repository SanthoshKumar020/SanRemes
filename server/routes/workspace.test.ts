import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import type { DecisionRow } from "../decision-log.ts";
import { release, snapshot } from "../checkpoints.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { CompanyStore } from "../company-store.ts";
import { WorkspaceActivityStore } from "../workspace/activity.ts";
import { WorkspaceCommentStore } from "../workspace/comments.ts";
import { WorkspaceProposalStore } from "../workspace/proposals.ts";
import { sha256Hex } from "../workspace/roots.ts";
import { TerminalSessionManager } from "../workspace/terminal-session.ts";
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
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-ws-routes-"));
  const root = mkdtempSync(join(tmpdir(), "sanremes-ws-routes-root-"));
  mkdirSync(join(root, "repo"));
  writeFileSync(join(root, "repo", "app.ts"), "const x = 1;\n");
  const companyStore = new CompanyStore({ dataDir, now: () => 1000 });
  const proposals = new WorkspaceProposalStore({ dataDir, now: () => 1000 });
  const activity = new WorkspaceActivityStore({ dataDir, now: () => 1000 });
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
    companyStore, proposals, activity, comments, terminals: new TerminalSessionManager(), store,
    language: () => undefined,
    decide: (row) => { decisions.push(row); },
    notify: () => {},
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
  return { dataDir, root, companyStore, proposals, messages, decisions, call, companyId: created.id };
}

describe("workspace routes", () => {
  it("lists the root and a subfolder, and refuses traversal", async () => {
    const fx = fixture();
    const listed = await fx.call(`/api/companies/${fx.companyId}/workspace`, "GET");
    expect(listed.sent[0]?.status).toBe(200);
    const body = listed.sent[0]?.body as { root: string; entries: Array<{ name: string; kind: string }> };
    expect(body.root).toBe(fx.root);
    expect(body.entries.map((entry) => entry.name)).toEqual(["repo"]);
    const sub = await fx.call(`/api/companies/${fx.companyId}/workspace?path=repo`, "GET");
    const subBody = sub.sent[0]?.body as { entries: Array<{ name: string }> } | undefined;
    expect(subBody?.entries?.map((entry) => entry.name)).toEqual(["app.ts"]);
    const escaped = await fx.call(`/api/companies/${fx.companyId}/workspace?path=../..`, "GET");
    expect(escaped.sent[0]?.status).toBe(400);
    const missing = await fx.call("/api/companies/no-such/workspace", "GET");
    expect(missing.sent[0]?.status).toBe(404);
  });

  it("reads a text file with its hash, and refuses binary and oversize files", async () => {
    const fx = fixture();
    const read = await fx.call(`/api/companies/${fx.companyId}/workspace/file?path=repo/app.ts`, "GET");
    expect(read.sent[0]?.status).toBe(200);
    const body = read.sent[0]?.body as { content: string; sha256: string };
    expect(body.content).toBe("const x = 1;\n");
    expect(body.sha256).toBe(sha256Hex("const x = 1;\n"));
    writeFileSync(join(fx.root, "repo", "blob.bin"), Buffer.from([0xff, 0xfe, 0x00, 0x41]));
    const binary = await fx.call(`/api/companies/${fx.companyId}/workspace/file?path=repo/blob.bin`, "GET");
    expect(binary.sent[0]?.status).toBe(415);
    writeFileSync(join(fx.root, "repo", "big.txt"), "x".repeat(300 * 1024));
    const big = await fx.call(`/api/companies/${fx.companyId}/workspace/file?path=repo/big.txt`, "GET");
    expect(big.sent[0]?.status).toBe(413);
  });

  it("stages a proposal, shows its card in the room, and lists it", async () => {
    const fx = fixture();
    const proposed = await fx.call(`/api/companies/${fx.companyId}/workspace/propose`, "POST", {
      files: [{ path: "repo/app.ts", expectedSha256: sha256Hex("const x = 1;\n"), newContent: "const x = 2;\n" }],
    });
    expect(proposed.sent[0]?.status).toBe(201);
    const body = proposed.sent[0]?.body as { proposalId: string; requestId: string };
    expect(body.proposalId).toBeTruthy();
    expect(body.requestId.startsWith("workspace-apply-")).toBe(true);
    expect(fx.messages).toHaveLength(1);
    const card = (fx.messages[0] as { card: Record<string, unknown> }).card;
    expect(card.requestId).toBe(body.requestId);
    expect(card.tool).toBe("workspace_apply");
    expect((card.workspaceApply as { files: Array<{ path: string }> }).files).toEqual([
      { path: "repo/app.ts", expectedSha256: sha256Hex("const x = 1;\n"), newContent: "const x = 2;\n" },
    ]);
    expect(fx.decisions.at(-1)).toMatchObject({ decision: "card-shown", source: "workspace" });
    const listed = await fx.call(`/api/companies/${fx.companyId}/workspace/proposals`, "GET");
    const listedBody = listed.sent[0]?.body as { proposals: Array<{ status: string; threadId: string }> } | undefined;
    const proposals = listedBody?.proposals ?? [];
    expect(proposals).toHaveLength(1);
    expect(proposals[0]?.status).toBe("pending");
    expect(proposals[0]?.threadId).toBe("t1");
    const one = await fx.call(`/api/companies/${fx.companyId}/workspace/proposals/${body.proposalId}`, "GET");
    expect(one.sent[0]?.status).toBe(200);
    const oneBody = one.sent[0]?.body as { proposal: { files: Array<{ newContent: string }> } } | undefined;
    expect(oneBody?.proposal.files[0]?.newContent).toBe("const x = 2;\n");
    const gone = await fx.call(`/api/companies/${fx.companyId}/workspace/proposals/no-such`, "GET");
    expect(gone.sent[0]?.status).toBe(404);
  });

  it("refuses an escaping path, an empty proposal and too many files", async () => {
    const fx = fixture();
    const escaped = await fx.call(`/api/companies/${fx.companyId}/workspace/propose`, "POST", {
      files: [{ path: "../escape.ts", expectedSha256: null, newContent: "x" }],
    });
    expect(escaped.sent[0]?.status).toBe(400);
    const empty = await fx.call(`/api/companies/${fx.companyId}/workspace/propose`, "POST", { files: [] });
    expect(empty.sent[0]?.status).toBe(400);
    const many = await fx.call(`/api/companies/${fx.companyId}/workspace/propose`, "POST", {
      files: Array.from({ length: 11 }, (_, i) => ({ path: `f${i}.txt`, expectedSha256: null, newContent: "x" })),
    });
    expect(many.sent[0]?.status).toBe(400);
    expect(fx.messages).toHaveLength(0);
  });

  it("refuses to propose for a company with no room or no folder", async () => {
    const fx = fixture();
    const noRoom = fx.companyStore.create({ goal: "another app", packId: "software", proposal });
    if ("error" in noRoom) throw new Error(noRoom.error);
    fx.companyStore.accept(noRoom.id);
    fx.companyStore.update(noRoom.id, { workspaceRoot: fx.root });
    const refused = await fx.call(`/api/companies/${noRoom.id}/workspace/propose`, "POST", {
      files: [{ path: "a.txt", expectedSha256: null, newContent: "x" }],
    });
    expect(refused.sent[0]?.status).toBe(400);
    const noFolder = fx.companyStore.create({ goal: "third app", packId: "software", proposal });
    if ("error" in noFolder) throw new Error(noFolder.error);
    const noFolderCall = await fx.call(`/api/companies/${noFolder.id}/workspace`, "GET");
    expect(noFolderCall.sent[0]?.status).toBe(400);
  });

  it("passes through routes it does not own", async () => {
    const fx = fixture();
    const { out } = await fx.call("/api/companies", "GET");
    expect(out).toBe(PASS);
  });
});

describe("workspace checkpoints", () => {
  const checkpointDirs: string[] = [];
  afterAll(async () => {
    for (const dir of checkpointDirs) await removeTempDir(dir);
  });

  it("lists a bot folder's checkpoints newest first and restores one", async () => {
    const fx = fixture();
    const cwd = mkdtempSync(join(tmpdir(), "sanremes-ws-ckpt-"));
    checkpointDirs.push(cwd);
    writeFileSync(join(cwd, "a.txt"), "before");
    const first = await snapshot("b1", cwd, "first turn", undefined, { pin: "route-A" });
    writeFileSync(join(cwd, "a.txt"), "after");
    const second = await snapshot("b1", cwd, "second turn");
    const listed = await fx.call(`/api/workspaces/checkpoints?botId=b1&cwd=${encodeURIComponent(cwd)}`, "GET");
    expect(listed.sent[0]?.status).toBe(200);
    const body = listed.sent[0]?.body as { checkpoints: Array<{ hash: string; label: string; at: number }> };
    expect(body.checkpoints.map((entry) => entry.hash)).toEqual([second, first]);
    expect(body.checkpoints.map((entry) => entry.label)).toEqual(["second turn", "first turn"]);
    const restored = await fx.call("/api/workspaces/checkpoints/restore", "POST", { botId: "b1", cwd, hash: first });
    expect(restored.sent[0]?.status).toBe(200);
    const restoredBody = restored.sent[0]?.body as { restored: boolean } | undefined;
    expect(restoredBody?.restored).toBe(true);
    expect(readFileSync(join(cwd, "a.txt"), "utf8")).toBe("before");
    await release("b1", cwd, "route-A");
  });

  it("refuses bad input, an unknown bot, and a forged hash", async () => {
    const fx = fixture();
    expect((await fx.call("/api/workspaces/checkpoints", "GET")).sent[0]?.status).toBe(400);
    expect((await fx.call("/api/workspaces/checkpoints?botId=nope&cwd=/tmp", "GET")).sent[0]?.status).toBe(404);
    const forged = await fx.call("/api/workspaces/checkpoints/restore", "POST", { botId: "b1", cwd: "/tmp", hash: "f".repeat(40) });
    expect(forged.sent[0]?.status).toBe(200);
    const forgedBody = forged.sent[0]?.body as { restored: boolean } | undefined;
    expect(forgedBody?.restored).toBe(false);
    const short = await fx.call("/api/workspaces/checkpoints/restore", "POST", { botId: "b1", cwd: "/tmp", hash: "abc" });
    expect(short.sent[0]?.status).toBe(400);
    const unknownBot = await fx.call("/api/workspaces/checkpoints/restore", "POST", { botId: "nope", cwd: "/tmp", hash: "f".repeat(40) });
    expect(unknownBot.sent[0]?.status).toBe(404);
  });
});
