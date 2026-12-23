// Companies live in one JSON file under the data dir (`companies.json`):
// the goal, the accepted proposal, the room and role bots, the shared
// connection grants, the open tool requests, and the connection audit trail.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  CompanyActivateBody,
  CompanyAuditEntry,
  CompanyConnectionGrantBody,
  CompanyCreateBody,
  CompanyPackId,
  CompanyRecord,
  CompanyToolRequest,
  CompanyUpdateBody,
} from "../shared/company.ts";
import { toolRequestText } from "../src/lib/company.ts";
import { writeFileAtomic } from "./atomic.ts";

const FILE = "companies.json";
const ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface CompanyStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  companies: CompanyRecord[];
}

const emptyFile = (): StoredFile => ({ companies: [] });

function isRecord(value: unknown): value is CompanyRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<CompanyRecord>;
  return typeof record.id === "string" && typeof record.name === "string" && typeof record.goal === "string"
    && typeof record.packId === "string" && Array.isArray(record.connections) && Array.isArray(record.toolRequests) && Array.isArray(record.audit);
}

export class CompanyStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: CompanyStoreDeps) {
    this.dir = deps.dataDir;
    this.now = deps.now ?? Date.now;
  }

  private path(): string {
    return join(this.dir, FILE);
  }

  private read(): StoredFile {
    if (this.cache) return this.cache;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(readFileSync(this.path(), "utf8")) as unknown;
    } catch {
      parsed = null;
    }
    const file = parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as StoredFile).companies)
      && (parsed as StoredFile).companies.every(isRecord)
      ? (parsed as StoredFile)
      : emptyFile();
    this.cache = file;
    return file;
  }

  private write(file: StoredFile): void {
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.path(), `${JSON.stringify(file, null, 2)}\n`);
    this.cache = file;
  }

  list(): CompanyRecord[] {
    return this.read().companies.map((company) => structuredClone(company));
  }

  get(id: string): CompanyRecord | null {
    if (!ID.test(id)) return null;
    const found = this.read().companies.find((company) => company.id === id);
    return found ? structuredClone(found) : null;
  }

  create(body: CompanyCreateBody): CompanyRecord | { error: string } {
    const goal = typeof body.goal === "string" ? body.goal.trim() : "";
    if (!goal) return { error: "goal must be a non-empty string" };
    if (goal.length > 2000) return { error: "goal must be at most 2000 characters" };
    if (body.packId !== "software" && body.packId !== "data" && body.packId !== "marketing" && body.packId !== "student" && body.packId !== "small-business") return { error: "packId must be software, data, marketing, student or small-business" };
    if (!body.proposal || typeof body.proposal !== "object" || Array.isArray(body.proposal)) return { error: "proposal must be an object" };
    const proposal = body.proposal;
    if (typeof proposal.mission !== "string" || !proposal.mission.trim()) return { error: "proposal.mission must be a non-empty string" };
    if (!Array.isArray(proposal.roles) || proposal.roles.length === 0 || proposal.roles.some((role) => typeof role?.role !== "string" || !role.role.trim())) {
      return { error: "proposal.roles must be a non-empty list of roles" };
    }
    if (!Array.isArray(proposal.tools) || proposal.tools.some((entry) => typeof entry?.slug !== "string" || !entry.slug.trim())) {
      return { error: "proposal.tools must be a list of tools" };
    }
    if (typeof proposal.firstMilestone !== "string" || !proposal.firstMilestone.trim()) return { error: "proposal.firstMilestone must be a non-empty string" };
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 100) : goal.split(/\s+/).slice(0, 4).join(" ");
    const at = this.now();
    const record: CompanyRecord = {
      id: randomUUID(),
      name,
      goal,
      packId: body.packId as CompanyPackId,
      status: "proposed",
      proposal: structuredClone(proposal),
      bots: [],
      groupId: null,
      connections: [],
      toolRequests: [],
      audit: [],
      createdAt: at,
      updatedAt: at,
    };
    const file = this.read();
    file.companies.push(record);
    this.write(file);
    return structuredClone(record);
  }

  /** Accepting the proposal starts nothing yet: bots and the room come with activation. */
  accept(id: string): CompanyRecord | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    if (record.status !== "proposed") return { error: `company is ${record.status}, not proposed` };
    record.status = "accepted";
    record.updatedAt = this.now();
    this.write(file);
    return structuredClone(record);
  }

  /** The team starts: the room, the role bots, and the connections the
   * person already made, as grants naming the roles that may use each. */
  /** Bind or rebind the team's working folder. The path itself is validated
   * by the route; the store only records the normalised root. */
  update(id: string, body: CompanyUpdateBody): CompanyRecord | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    if (body.workspaceRoot !== undefined) record.workspaceRoot = body.workspaceRoot;
    record.updatedAt = this.now();
    this.write(file);
    return structuredClone(record);
  }

  activate(id: string, body: CompanyActivateBody): CompanyRecord | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    if (record.status !== "accepted") return { error: `company is ${record.status}, not accepted` };
    if (typeof body.groupId !== "string" || !body.groupId.trim()) return { error: "groupId must be a non-empty string" };
    if (!Array.isArray(body.bots) || body.bots.length === 0 || body.bots.some((entry) => typeof entry?.role !== "string" || typeof entry?.botId !== "string")) {
      return { error: "bots must be a non-empty list of role bots" };
    }
    const at = this.now();
    record.groupId = body.groupId;
    record.bots = body.bots.map((entry) => ({ role: entry.role, botId: entry.botId }));
    for (const grant of body.connections ?? []) {
      if (typeof grant?.app !== "string" || !grant.app.trim() || !Array.isArray(grant.allowedRoles)) continue;
      record.connections.push({
        app: grant.app,
        appLabel: grant.appLabel || grant.app,
        ...(grant.connectionId ? { connectionId: grant.connectionId } : {}),
        allowedRoles: [...grant.allowedRoles],
        grantedAt: at,
      });
      record.audit.push({ at, action: "grant", actor: "person", app: grant.app, detail: `Connected ${grant.appLabel || grant.app} for ${grant.allowedRoles.join(", ") || "the team"}.` });
    }
    record.status = "active";
    record.updatedAt = at;
    this.write(file);
    return structuredClone(record);
  }

  raiseToolRequest(id: string, body: { botId: string; app: string; appLabel?: string; purpose: string; threadId?: string }): CompanyToolRequest | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    if (record.status !== "active") return { error: "company is not active" };
    if (typeof body.botId !== "string" || !body.botId.trim()) return { error: "botId must be a non-empty string" };
    if (typeof body.app !== "string" || !body.app.trim()) return { error: "app must be a non-empty string" };
    if (typeof body.purpose !== "string" || !body.purpose.trim()) return { error: "purpose must be a non-empty string" };
    const open = record.toolRequests.find((request) => request.status === "open" && request.app === body.app && request.botId === body.botId);
    if (open) return structuredClone(open);
    const at = this.now();
    const request: CompanyToolRequest = {
      id: randomUUID(),
      at,
      app: body.app,
      appLabel: body.appLabel || body.app,
      botId: body.botId,
      purpose: body.purpose.trim().slice(0, 500),
      ...(body.threadId ? { threadId: body.threadId } : {}),
      status: "open",
    };
    record.toolRequests.push(request);
    record.updatedAt = at;
    this.write(file);
    return structuredClone(request);
  }

  /** The person's answer to a tool request. "connect" also grants the app to
   * the roles that need it and logs the bot's use, with its purpose. */
  resolveToolRequest(
    id: string,
    requestId: string,
    decision: "connect" | "fallback" | "skip",
    connectionId?: string,
  ): CompanyRecord | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    const request = record.toolRequests.find((entry) => entry.id === requestId);
    if (!request) return { error: "no such tool request" };
    if (request.status !== "open") return { error: `tool request is ${request.status}` };
    const at = this.now();
    request.status = decision === "connect" ? "connected" : decision === "fallback" ? "fallback" : "skipped";
    request.resolvedAt = at;
    if (decision === "connect") {
      const bot = record.bots.find((entry) => entry.botId === request.botId);
      const roles = bot ? [bot.role] : record.proposal.roles.map((role) => role.role);
      const existing = record.connections.find((grant) => grant.app === request.app && grant.revokedAt === undefined);
      if (existing) {
        if (!existing.allowedRoles.includes(roles[0]!)) existing.allowedRoles.push(roles[0]!);
      } else {
        record.connections.push({
          app: request.app,
          appLabel: request.appLabel,
          ...(connectionId ? { connectionId } : {}),
          allowedRoles: roles,
          grantedAt: at,
        });
      }
      record.audit.push({
        at,
        action: "use",
        actor: "person",
        botId: request.botId,
        app: request.app,
        detail: toolRequestText(request.appLabel, request.purpose),
      });
    }
    record.updatedAt = at;
    this.write(file);
    return structuredClone(record);
  }

  /** Grant a proposal tool after setup: a required tool connected late, or
   * one reconnected after a revoke. Idempotent — a live grant keeps its
   * place and gains any roles it was missing. */
  grantConnection(id: string, body: CompanyConnectionGrantBody): CompanyRecord | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    if (record.status !== "active") return { error: "company is not active" };
    const tool = record.proposal.tools.find((entry) => entry.slug === body?.app);
    if (!tool) return { error: `${body?.app} is not one of this company's tools` };
    const roster = record.proposal.roles.map((role) => role.role);
    const roles = Array.isArray(body.allowedRoles)
      ? roster.filter((role) => body.allowedRoles.includes(role))
      : [];
    const allowedRoles = roles.length ? roles : roster;
    const at = this.now();
    const existing = record.connections.find((grant) => grant.app === tool.slug && grant.revokedAt === undefined);
    if (existing) {
      existing.allowedRoles = roster.filter((role) => existing.allowedRoles.includes(role) || allowedRoles.includes(role));
    } else {
      record.connections.push({
        app: tool.slug,
        appLabel: tool.label,
        ...(body.connectionId ? { connectionId: body.connectionId } : {}),
        allowedRoles,
        grantedAt: at,
      });
      record.audit.push({ at, action: "grant", actor: "person", app: tool.slug, detail: `Connected ${tool.label} for ${allowedRoles.join(", ") || "the team"}.` });
    }
    record.updatedAt = at;
    this.write(file);
    return structuredClone(record);
  }

  /** Revoke a shared connection: the grant stays listed as revoked, and no
   * role may use it again until the person connects it anew. */
  revokeConnection(id: string, app: string): CompanyRecord | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    const grant = record.connections.find((entry) => entry.app === app && entry.revokedAt === undefined);
    if (!grant) return { error: `no live connection to ${app}` };
    const at = this.now();
    grant.revokedAt = at;
    record.audit.push({ at, action: "revoke", actor: "person", app, detail: `Revoked ${grant.appLabel}.` });
    record.updatedAt = at;
    this.write(file);
    return structuredClone(record);
  }

  /** A bot used a shared connection for named work: the audit line the
   * person sees, and the record's own trail. */
  recordConnectionUse(id: string, body: { botId: string; app: string; detail: string }): CompanyAuditEntry | { error: string } {
    const file = this.read();
    const record = file.companies.find((company) => company.id === id);
    if (!record) return { error: "no such company" };
    if (typeof body.botId !== "string" || !body.botId.trim()) return { error: "botId must be a non-empty string" };
    if (typeof body.app !== "string" || !body.app.trim()) return { error: "app must be a non-empty string" };
    if (typeof body.detail !== "string" || !body.detail.trim()) return { error: "detail must be a non-empty string" };
    const grant = record.connections.find((entry) => entry.app === body.app && entry.revokedAt === undefined);
    if (!grant) return { error: `no live connection to ${body.app}` };
    const entry: CompanyAuditEntry = {
      at: this.now(),
      action: "use",
      actor: "person",
      botId: body.botId,
      app: body.app,
      detail: body.detail.trim().slice(0, 500),
    };
    record.audit.push(entry);
    record.updatedAt = entry.at;
    this.write(file);
    return structuredClone(entry);
  }

  openToolRequests(): Array<{ company: CompanyRecord; request: CompanyToolRequest }> {
    const out: Array<{ company: CompanyRecord; request: CompanyToolRequest }> = [];
    for (const company of this.read().companies) {
      for (const request of company.toolRequests) {
        if (request.status === "open") out.push({ company: structuredClone(company), request: structuredClone(request) });
      }
    }
    return out;
  }
}
