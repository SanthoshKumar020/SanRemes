// A company workspace's routes: the bound folder's listing and files, and
// the staged change proposals a bot makes. A proposal never writes: it
// stages the files and shows an approval card in the company's room, and
// only the card's answer writes, through the workspace-apply resolver.
//   GET  /api/companies/:id/workspace?path=<rel>   the folder's entries
//   GET  /api/companies/:id/workspace/file?path=<rel>  one text file, at most 256 KiB
//   GET  /api/companies/:id/workspace/proposals    staged proposals, newest first
//   POST /api/companies/:id/workspace/propose {files}  stage a proposal and show its card
//   GET  /api/companies/:id/workspace/git-status   the folder's git branch and state
//   POST /api/companies/:id/workspace/test-run     detect and run the project's tests
//   POST /api/companies/:id/workspace/run {command}  run one command in the folder
//   POST /api/companies/:id/workspace/terminal/start  open a persistent shell in the folder
//   POST /api/companies/:id/workspace/terminal/input {sessionId, text}  type into the shell
//   GET  /api/companies/:id/workspace/terminal/output?sessionId=&after=  output since a sequence
//   POST /api/companies/:id/workspace/terminal/stop {sessionId}  kill the shell
//   GET  /api/companies/:id/workspace/activity     recorded workspace activity, newest first
//   GET  /api/companies/:id/workspace/comments?proposalId=<id>  diff-line comments
//   POST /api/companies/:id/workspace/comments     add one, and post it to the room
//   GET  /api/workspaces/checkpoints?botId=<id>&cwd=<path>  a bot folder's snapshots, newest first
//   POST /api/workspaces/checkpoints/restore {botId, cwd, hash}  restore the folder to a snapshot
// Security: every path goes through resolveWorkspacePath (no `..`, no link
// out of the root); a proposal is capped at 10 files and 256 KiB total, and
// the governance gate gets the first say: a deny refuses before any card.
// Commands run only inside the root, through the same gate (shell class, so
// the safety floor scans the command): a deny refuses, and anything else
// runs because the person typed or clicked it themselves — the run is logged
// either way. Command output is capped and the run is timeout-bounded.
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { listCheckpoints, restoreCheckpoint } from "../checkpoints.ts";
import type { DecisionRow } from "../decision-log.ts";
import { evaluateGate } from "../governance/index.ts";
import type { CompanyStore } from "../company-store.ts";
import { buildNotification, type Notification } from "../notify.ts";
import { serverLine } from "../server-lines.ts";
import type { Store } from "../store.ts";
import { type WorkspaceActivityStore } from "../workspace/activity.ts";
import { type WorkspaceCommentStore } from "../workspace/comments.ts";
import { readWorkspaceGitStatus } from "../workspace/git-status.ts";
import { MAX_PROPOSAL_BYTES, MAX_PROPOSAL_FILES, type WorkspaceProposalStore } from "../workspace/proposals.ts";
import { resolveWorkspacePath, sha256Hex } from "../workspace/roots.ts";
import { runWorkspaceCommand, WORKSPACE_TEST_TIMEOUT_MS } from "../workspace/run-command.ts";
import { TerminalSessionManager } from "../workspace/terminal-session.ts";
import { detectTestCommand } from "../workspace/test-command.ts";
import type { WorkspaceActivityEvent, WorkspaceCommentBody, WorkspaceEntry, WorkspaceProposeBody } from "../../shared/workspace.ts";
import type { CompanyRecord } from "../../shared/company.ts";
import { PASS, type RouteHandler } from "./table.ts";

/** One text file, at most 256 KiB: a card shows all of what it would save. */
export const WORKSPACE_FILE_LIMIT = 256 * 1024;

export interface WorkspaceRouteDeps {
  companyStore: CompanyStore;
  proposals: WorkspaceProposalStore;
  activity: WorkspaceActivityStore;
  comments: WorkspaceCommentStore;
  /** The live terminal sessions; a fresh manager when the caller passes none. */
  terminals?: TerminalSessionManager;
  store: Pick<Store, "appendMessage" | "bot" | "group">;
  language(threadId: string): string | undefined;
  decide(row: Omit<DecisionRow, "at">): void;
  notify(notification: Notification | null): void;
  decisions?(threadId: string): DecisionRow[];
}

const MAX_COMMAND_LENGTH = 2000;
const MAX_COMMENT_LENGTH = 2000;

const WORKSPACE = /^\/api\/companies\/([\w-]{1,128})\/workspace$/;
const WORKSPACE_FILE = /^\/api\/companies\/([\w-]{1,128})\/workspace\/file$/;
const WORKSPACE_PROPOSALS = /^\/api\/companies\/([\w-]{1,128})\/workspace\/proposals$/;
const WORKSPACE_PROPOSAL = /^\/api\/companies\/([\w-]{1,128})\/workspace\/proposals\/([\w-]{1,128})$/;
const WORKSPACE_PROPOSE = /^\/api\/companies\/([\w-]{1,128})\/workspace\/propose$/;
const WORKSPACE_GIT_STATUS = /^\/api\/companies\/([\w-]{1,128})\/workspace\/git-status$/;
const WORKSPACE_TEST_RUN = /^\/api\/companies\/([\w-]{1,128})\/workspace\/test-run$/;
const WORKSPACE_RUN = /^\/api\/companies\/([\w-]{1,128})\/workspace\/run$/;
const WORKSPACE_TERMINAL_START = /^\/api\/companies\/([\w-]{1,128})\/workspace\/terminal\/start$/;
const WORKSPACE_TERMINAL_INPUT = /^\/api\/companies\/([\w-]{1,128})\/workspace\/terminal\/input$/;
const WORKSPACE_TERMINAL_OUTPUT = /^\/api\/companies\/([\w-]{1,128})\/workspace\/terminal\/output$/;
const WORKSPACE_TERMINAL_STOP = /^\/api\/companies\/([\w-]{1,128})\/workspace\/terminal\/stop$/;
const WORKSPACE_ACTIVITY = /^\/api\/companies\/([\w-]{1,128})\/workspace\/activity$/;
const WORKSPACE_COMMENTS = /^\/api\/companies\/([\w-]{1,128})\/workspace\/comments$/;
const WORKSPACE_CHECKPOINTS = /^\/api\/workspaces\/checkpoints$/;
const WORKSPACE_CHECKPOINT_RESTORE = /^\/api\/workspaces\/checkpoints\/restore$/;
const BOT_ID = /^[\w-]{1,128}$/;
const CHECKPOINT_HASH = /^[0-9a-f]{40}$/;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The folder commands run in: `repo/` when it exists, else the root. */
function runDir(root: string): string {
  const repo = resolveWorkspacePath(root, "repo");
  if (repo) {
    try {
      if (statSync(repo).isDirectory()) return repo;
    } catch {
      // No repo folder: the root is the working folder.
    }
  }
  return resolveWorkspacePath(root, "") ?? root;
}

export function createWorkspaceRoutes(deps: WorkspaceRouteDeps): RouteHandler {
  const { companyStore, proposals, store } = deps;
  const terminals = deps.terminals ?? new TerminalSessionManager();

  /** One gated command run: the governance gate (shell class, so the safety
   * floor scans the command) decides first; a deny refuses and is logged.
   * Anything else runs, because the person typed or clicked the command
   * themselves, and the run is logged either way. */
  async function gatedRun(
    company: CompanyRecord,
    command: string,
    timeoutMs: number | undefined,
    action: "ran-tests" | "ran-command",
  ): Promise<{ status: number; body: unknown }> {
    const botId = company.bots[0]?.botId;
    const bot = botId ? store.bot(botId) : undefined;
    if (!botId || !bot) return { status: 400, body: { error: "the company has no bots yet" } };
    const group = company.groupId ? store.group(company.groupId) : undefined;
    const threadId = group?.threadId;
    const gate = evaluateGate({ botId, tool: "shell", threadId, args: { companyId: company.id, command } });
    const requestId = `workspace-command-${randomUUID()}`;
    if (gate.verdict === "deny") {
      if (threadId) {
        deps.decide({ threadId, requestId, botId, botName: bot.name, tool: "shell", summary: command.slice(0, 200), decision: "auto-denied", source: "governance", rule: gate.rule });
      }
      return { status: 403, body: { error: gate.reason } };
    }
    const result = await runWorkspaceCommand(runDir(company.workspaceRoot!), command, timeoutMs === undefined ? {} : { timeoutMs });
    if (threadId) {
      deps.decide({ threadId, requestId, botId, botName: bot.name, tool: "shell", summary: command.slice(0, 200), decision: "auto-approved", source: "governance", rule: gate.rule });
    }
    const outcome = result.timedOut ? "timed out" : result.exitCode === 0 ? "passed" : `failed (exit ${result.exitCode})`;
    deps.activity.record(company.id, "You", action, action === "ran-tests" ? `${command} — ${outcome}` : command.slice(0, 120));
    return { status: 200, body: result };
  }

  return async ({ req, res, url, path, method, json, readBody }) => {
    let m: RegExpMatchArray | null = null;
    m = path.match(WORKSPACE);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const rel = url.searchParams.get("path") ?? "";
      const target = resolveWorkspacePath(company.workspaceRoot, rel);
      if (!target) return json(res, 400, { error: "that path is outside the workspace folder" });
      let stat;
      try {
        stat = statSync(target);
      } catch {
        return json(res, 404, { error: "no such folder" });
      }
      if (!stat.isDirectory()) return json(res, 400, { error: "that path is a file, not a folder" });
      const entries: WorkspaceEntry[] = [];
      for (const entry of readdirSync(target, { withFileTypes: true })) {
        let size: number | undefined;
        let mtime: number | undefined;
        let isDir = entry.isDirectory();
        try {
          const entryStat = statSync(join(target, entry.name));
          isDir = entryStat.isDirectory();
          if (entryStat.isFile()) size = entryStat.size;
          mtime = entryStat.mtimeMs;
        } catch {
          // A file that vanished mid-listing is skipped, not fatal.
        }
        entries.push({
          name: entry.name,
          rel: rel ? `${rel}/${entry.name}` : entry.name,
          kind: isDir ? "dir" : "file",
          ...(size !== undefined ? { size } : {}),
          ...(mtime !== undefined ? { mtime } : {}),
        });
      }
      entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "dir" ? -1 : 1));
      return json(res, 200, { root: company.workspaceRoot, rel, entries });
    }
    m = path.match(WORKSPACE_FILE);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const rel = url.searchParams.get("path") ?? "";
      const target = resolveWorkspacePath(company.workspaceRoot, rel);
      if (!target || !rel) return json(res, 400, { error: "that path is outside the workspace folder" });
      let data: Buffer;
      try {
        const stat = statSync(target);
        if (!stat.isFile()) return json(res, 400, { error: "that path is a folder, not a file" });
        if (stat.size > WORKSPACE_FILE_LIMIT) return json(res, 413, { error: "that file is too large to open here" });
        data = readFileSync(target);
      } catch {
        return json(res, 404, { error: "no such file" });
      }
      const content = data.toString("utf8");
      if (!Buffer.from(content, "utf8").equals(data)) return json(res, 415, { error: "that file is not plain text" });
      deps.activity.record(company.id, "You", "viewed", rel);
      return json(res, 200, { rel, content, sha256: sha256Hex(data), size: data.length });
    }
    m = path.match(WORKSPACE_PROPOSALS);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      return json(res, 200, { proposals: proposals.list(company.id) });
    }
    m = path.match(WORKSPACE_PROPOSAL);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const proposal = proposals.get(m[2]!);
      if (!proposal || proposal.companyId !== company.id) return json(res, 404, { error: "no such proposal" });
      deps.activity.record(company.id, "You", "opened-proposal", proposal.files.map((file) => file.path).join(", "));
      return json(res, 200, { proposal: { proposalId: proposal.proposalId, requestId: proposal.requestId, status: proposal.status, files: proposal.files, createdAt: proposal.createdAt, threadId: proposal.threadId } });
    }
    m = path.match(WORKSPACE_PROPOSE);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const body = (await readBody(req)) as WorkspaceProposeBody | null;
      if (!isObject(body) || !Array.isArray(body.files) || body.files.length === 0) {
        return json(res, 400, { error: "propose at least one file" });
      }
      if (body.files.length > MAX_PROPOSAL_FILES) return json(res, 400, { error: `at most ${MAX_PROPOSAL_FILES} files per proposal` });
      let total = 0;
      for (const file of body.files) {
        if (!isObject(file) || typeof file.path !== "string" || !file.path || typeof file.newContent !== "string"
          || (file.expectedSha256 !== null && typeof file.expectedSha256 !== "string")) {
          return json(res, 400, { error: "each file needs a path, an expected hash or null, and new content" });
        }
        total += Buffer.byteLength(file.newContent, "utf8");
        if (!resolveWorkspacePath(company.workspaceRoot, file.path)) {
          return json(res, 400, { error: `${file.path} is outside the workspace folder` });
        }
      }
      if (total > MAX_PROPOSAL_BYTES) return json(res, 400, { error: "proposed content must total at most 256 KiB" });
      const group = company.groupId ? store.group(company.groupId) : undefined;
      const threadId = group?.threadId;
      if (!threadId) return json(res, 400, { error: "the company has no room yet" });
      const botId = company.bots[0]?.botId;
      const bot = botId ? store.bot(botId) : undefined;
      if (!botId || !bot) return json(res, 400, { error: "the company has no bots yet" });
      const gate = evaluateGate({ botId, tool: "workspace_apply", threadId, args: { companyId: company.id, files: body.files.map((file) => file.path) } });
      if (gate.verdict === "deny") {
        deps.decide({ threadId, requestId: `workspace-apply-${company.id}`, botId, botName: bot.name, tool: "workspace_apply", summary: body.files.map((file) => file.path).join(", "), decision: "auto-denied", source: "governance-deny", rule: gate.rule });
        return json(res, 403, { error: gate.reason });
      }
      const proposal = proposals.create({
        companyId: company.id, threadId, botId, root: company.workspaceRoot,
        files: body.files.map((file) => ({ path: file.path, expectedSha256: file.expectedSha256, newContent: file.newContent })),
      });
      const language = deps.language(threadId);
      const title = serverLine(language, "server.workspace.applyTitle", { count: proposal.files.length });
      const subtitle = serverLine(language, "server.workspace.applySubtitle", { files: proposal.files.map((file) => file.path).join(", ") });
      store.appendMessage(threadId, {
        role: "bot", kind: "options", from: { botId: bot.id, name: bot.name, color: bot.color },
        card: {
          title, subtitle,
          options: [serverLine(language, "server.outside.save"), serverLine(language, "server.outside.skip")],
          requestId: proposal.requestId, tool: "workspace_apply",
          workspaceApply: { companyId: company.id, proposalId: proposal.proposalId, root: proposal.root, files: proposal.files },
          ...(gate.verdict === "ask" ? { governance: { rule: gate.rule, reason: gate.reason, scope: gate.scope } } : {}),
        },
      });
      deps.decide({ threadId, requestId: proposal.requestId, botId, botName: bot.name, tool: "workspace_apply", summary: title, decision: "card-shown", source: "workspace" });
      deps.notify(buildNotification("approval", { id: bot.id, name: bot.name }, threadId, title));
      return json(res, 201, { proposalId: proposal.proposalId, requestId: proposal.requestId });
    }
    m = path.match(WORKSPACE_GIT_STATUS);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      return json(res, 200, await readWorkspaceGitStatus(company.workspaceRoot));
    }
    m = path.match(WORKSPACE_TEST_RUN);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const command = detectTestCommand(runDir(company.workspaceRoot));
      if (!command) return json(res, 200, { command: null, result: null });
      const run = await gatedRun(company, command, WORKSPACE_TEST_TIMEOUT_MS, "ran-tests");
      if (run.status !== 200) return json(res, run.status, run.body);
      return json(res, 200, { command, result: run.body });
    }
    m = path.match(WORKSPACE_RUN);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const body = await readBody(req);
      if (!isObject(body) || typeof body.command !== "string" || !body.command.trim() || body.command.length > MAX_COMMAND_LENGTH) {
        return json(res, 400, { error: "give a command to run, at most 2000 characters" });
      }
      const run = await gatedRun(company, body.command.trim(), undefined, "ran-command");
      return json(res, run.status, run.body);
    }
    m = path.match(WORKSPACE_TERMINAL_START);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const botId = company.bots[0]?.botId;
      const bot = botId ? store.bot(botId) : undefined;
      if (!botId || !bot) return json(res, 400, { error: "the company has no bots yet" });
      const group = company.groupId ? store.group(company.groupId) : undefined;
      const threadId = group?.threadId;
      const gate = evaluateGate({ botId, tool: "shell", threadId, args: { companyId: company.id, command: "interactive terminal" } });
      const requestId = `workspace-terminal-${randomUUID()}`;
      if (gate.verdict === "deny") {
        if (threadId) {
          deps.decide({ threadId, requestId, botId, botName: bot.name, tool: "shell", summary: "interactive terminal", decision: "auto-denied", source: "governance", rule: gate.rule });
        }
        return json(res, 403, { error: gate.reason });
      }
      const session = terminals.start(company.id, runDir(company.workspaceRoot));
      if (threadId) {
        deps.decide({ threadId, requestId, botId, botName: bot.name, tool: "shell", summary: "interactive terminal", decision: "auto-approved", source: "governance", rule: gate.rule });
      }
      deps.activity.record(company.id, "You", "ran-command", "interactive terminal");
      return json(res, 200, session);
    }
    m = path.match(WORKSPACE_TERMINAL_INPUT);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const body = await readBody(req);
      if (!isObject(body) || typeof body.sessionId !== "string" || !body.sessionId || typeof body.text !== "string" || !body.text || body.text.length > MAX_COMMAND_LENGTH) {
        return json(res, 400, { error: "give a session and text to type, at most 2000 characters" });
      }
      if (!terminals.write(company.id, body.sessionId, body.text)) {
        return json(res, 404, { error: "no such terminal session" });
      }
      return json(res, 200, { ok: true });
    }
    m = path.match(WORKSPACE_TERMINAL_OUTPUT);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const sessionId = url.searchParams.get("sessionId") ?? "";
      const after = Number(url.searchParams.get("after") ?? "0");
      const out = terminals.read(company.id, sessionId, Number.isFinite(after) && after >= 0 ? after : 0);
      if (!out) return json(res, 404, { error: "no such terminal session" });
      return json(res, 200, out);
    }
    m = path.match(WORKSPACE_TERMINAL_STOP);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const body = await readBody(req);
      if (!isObject(body) || typeof body.sessionId !== "string" || !body.sessionId) {
        return json(res, 400, { error: "give a session to stop" });
      }
      const stopped = terminals.stop(company.id, body.sessionId);
      return json(res, 200, { stopped });
    }
    m = path.match(WORKSPACE_ACTIVITY);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const events: WorkspaceActivityEvent[] = deps.activity.list(company.id);
      const group = company.groupId ? store.group(company.groupId) : undefined;
      const threadId = group?.threadId;
      if (threadId && deps.decisions) {
        for (const row of deps.decisions(threadId)) {
          if (row.tool !== "workspace_apply") continue;
          const at = Date.parse(row.at);
          if (Number.isNaN(at)) continue;
          if (row.decision === "card-shown") {
            events.push({ id: `decision-${row.requestId ?? row.at}`, at, actor: row.botName ?? "Bot", action: "proposed", detail: row.summary ?? "" });
          } else if (row.decision === "user-approved" || row.decision === "user-denied") {
            events.push({ id: `decision-${row.requestId ?? row.at}`, at, actor: row.botName ?? "Bot", action: "decided", detail: `${row.decision === "user-approved" ? "approved" : "denied"}: ${row.summary ?? ""}` });
          }
        }
        events.sort((a, b) => b.at - a.at);
      }
      return json(res, 200, { events: events.slice(0, 20) });
    }
    m = path.match(WORKSPACE_COMMENTS);
    if (m && method === "GET") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const proposalId = url.searchParams.get("proposalId") ?? "";
      if (!proposalId) return json(res, 400, { error: "give a proposalId" });
      const proposal = proposals.get(proposalId);
      if (proposal && proposal.companyId !== company.id) return json(res, 404, { error: "no such proposal" });
      return json(res, 200, { comments: deps.comments.list(proposalId) });
    }
    m = path.match(WORKSPACE_COMMENTS);
    if (m && method === "POST") {
      const company = companyStore.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!company.workspaceRoot) return json(res, 400, { error: "no workspace folder bound yet" });
      const body = (await readBody(req)) as WorkspaceCommentBody | null;
      if (!isObject(body) || typeof body.proposalId !== "string" || !body.proposalId || typeof body.path !== "string" || !body.path
        || typeof body.line !== "number" || !Number.isInteger(body.line) || body.line < 1
        || typeof body.text !== "string" || !body.text.trim() || body.text.length > MAX_COMMENT_LENGTH) {
        return json(res, 400, { error: "a comment needs a proposal, a path, a line number of at least 1, and text of at most 2000 characters" });
      }
      const proposal = proposals.get(body.proposalId);
      if (!proposal || proposal.companyId !== company.id) return json(res, 404, { error: "no such proposal" });
      if (!resolveWorkspacePath(company.workspaceRoot, body.path)) {
        return json(res, 400, { error: `${body.path} is outside the workspace folder` });
      }
      const comment = deps.comments.add({ proposalId: body.proposalId, path: body.path, line: body.line, author: "You", text: body.text.trim() });
      const group = company.groupId ? store.group(company.groupId) : undefined;
      const threadId = group?.threadId;
      if (threadId) {
        store.appendMessage(threadId, {
          role: "user", kind: "text",
          text: `Workspace comment on ${body.path} line ${body.line}: ${body.text.trim()}`,
        });
      }
      deps.activity.record(company.id, "You", "commented", `${body.path}:${body.line}`);
      return json(res, 201, { comment });
    }
    m = path.match(WORKSPACE_CHECKPOINTS);
    if (m && method === "GET") {
      const botId = url.searchParams.get("botId") ?? "";
      const cwd = url.searchParams.get("cwd") ?? "";
      if (!BOT_ID.test(botId) || !cwd) return json(res, 400, { error: "give a botId and cwd" });
      if (!store.bot(botId)) return json(res, 404, { error: "no such bot" });
      return json(res, 200, { checkpoints: await listCheckpoints(botId, cwd) });
    }
    m = path.match(WORKSPACE_CHECKPOINT_RESTORE);
    if (m && method === "POST") {
      const body = await readBody(req);
      if (!isObject(body) || typeof body.botId !== "string" || typeof body.cwd !== "string" || typeof body.hash !== "string"
        || !BOT_ID.test(body.botId) || !body.cwd || !CHECKPOINT_HASH.test(body.hash)) {
        return json(res, 400, { error: "give a botId, a cwd, and a full checkpoint hash" });
      }
      if (!store.bot(body.botId)) return json(res, 404, { error: "no such bot" });
      return json(res, 200, { restored: await restoreCheckpoint(body.botId, body.cwd, body.hash) });
    }
    return PASS;
  };
}
