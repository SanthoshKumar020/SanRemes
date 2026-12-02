// A company workspace's routes: the bound folder's listing and files, and
// the staged change proposals a bot makes. A proposal never writes: it
// stages the files and shows an approval card in the company's room, and
// only the card's answer writes, through the workspace-apply resolver.
//   GET  /api/companies/:id/workspace?path=<rel>   the folder's entries
//   GET  /api/companies/:id/workspace/file?path=<rel>  one text file, at most 256 KiB
//   GET  /api/companies/:id/workspace/proposals    staged proposals, newest first
//   POST /api/companies/:id/workspace/propose {files}  stage a proposal and show its card
// Security: every path goes through resolveWorkspacePath (no `..`, no link
// out of the root); a proposal is capped at 10 files and 256 KiB total, and
// the governance gate gets the first say: a deny refuses before any card.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import type { DecisionRow } from "../decision-log.ts";
import { evaluateGate } from "../governance/index.ts";
import type { CompanyStore } from "../company-store.ts";
import { buildNotification, type Notification } from "../notify.ts";
import { serverLine } from "../server-lines.ts";
import type { Store } from "../store.ts";
import { MAX_PROPOSAL_BYTES, MAX_PROPOSAL_FILES, type WorkspaceProposalStore } from "../workspace/proposals.ts";
import { resolveWorkspacePath, sha256Hex } from "../workspace/roots.ts";
import type { WorkspaceEntry, WorkspaceProposeBody } from "../../shared/workspace.ts";
import { PASS, type RouteHandler } from "./table.ts";

/** One text file, at most 256 KiB: a card shows all of what it would save. */
export const WORKSPACE_FILE_LIMIT = 256 * 1024;

export interface WorkspaceRouteDeps {
  companyStore: CompanyStore;
  proposals: WorkspaceProposalStore;
  store: Pick<Store, "appendMessage" | "bot" | "group">;
  language(threadId: string): string | undefined;
  decide(row: Omit<DecisionRow, "at">): void;
  notify(notification: Notification | null): void;
}

const WORKSPACE = /^\/api\/companies\/([\w-]{1,128})\/workspace$/;
const WORKSPACE_FILE = /^\/api\/companies\/([\w-]{1,128})\/workspace\/file$/;
const WORKSPACE_PROPOSALS = /^\/api\/companies\/([\w-]{1,128})\/workspace\/proposals$/;
const WORKSPACE_PROPOSAL = /^\/api\/companies\/([\w-]{1,128})\/workspace\/proposals\/([\w-]{1,128})$/;
const WORKSPACE_PROPOSE = /^\/api\/companies\/([\w-]{1,128})\/workspace\/propose$/;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function createWorkspaceRoutes(deps: WorkspaceRouteDeps): RouteHandler {
  const { companyStore, proposals, store } = deps;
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
    return PASS;
  };
}
