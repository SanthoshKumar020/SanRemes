// Company operating-surface routes, delegated from the company routes so
// server/index.ts stays untouched: the Executive Cockpit, the async standup,
// and the unified company inbox with approve / snooze / done triage.
import type { CompanyStore } from "../company-store.ts";
import { buildCockpit, buildStandupDigest, classifyCompanyInbox, nextStandupAt } from "../company-cockpit.ts";
import { CompanyInboxStore } from "../company-inbox-store.ts";
import { StandupStore } from "../company-standups.ts";
import { CommsStore } from "../comms-store.ts";
import { DepartmentStore } from "../departments.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CompanyUiRouteDeps {
  companies: CompanyStore;
  dataDir: string;
}

const COCKPIT = /^\/api\/companies\/([\w-]{1,128})\/cockpit$/;
const STANDUPS = /^\/api\/companies\/([\w-]{1,128})\/standups$/;
const STANDUP_APPROVE = /^\/api\/companies\/([\w-]{1,128})\/standups\/([\w-]{1,128})\/approve$/;
const COMPANY_INBOX = /^\/api\/companies\/([\w-]{1,128})\/company-inbox$/;
const INBOX_ITEM = /^\/api\/companies\/([\w-]{1,128})\/company-inbox\/([^/]+)\/(snooze|done|approve)$/;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const dayKey = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export function createCompanyUiRoutes(deps: CompanyUiRouteDeps): RouteHandler {
  const { companies, dataDir } = deps;
  const departments = new DepartmentStore({ dataDir });
  const comms = new CommsStore({ dataDir });
  const standups = new StandupStore({ dataDir });
  const inboxStore = new CompanyInboxStore({ dataDir });

  const draftsAndMessages = (companyId: string) => {
    const drafts = comms.listInboxes(companyId).flatMap((inbox) => comms.listDrafts(inbox.id));
    const messages = comms.listInboxes(companyId).flatMap((inbox) => comms.listMessages(inbox.id));
    return { drafts, messages };
  };

  return async ({ req, res, path, method, json, readBody }) => {
    let m: RegExpMatchArray | null = null;
    m = path.match(COCKPIT);
    if (m && method === "GET") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const { drafts, messages } = draftsAndMessages(m[1]!);
      return json(res, 200, {
        cockpit: buildCockpit({
          company,
          departments: departments.list(m[1]!),
          drafts,
          messages,
          toolRequests: company.toolRequests,
          meetings: comms.listMeetings(m[1]!),
          now: Date.now(),
        }),
      });
    }
    m = path.match(STANDUPS);
    if (m && method === "GET") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const { drafts, messages } = draftsAndMessages(m[1]!);
      const records = standups.list(m[1]!);
      const today = buildStandupDigest({
        company,
        departments: departments.list(m[1]!),
        drafts,
        messages,
        previousDigests: records.filter((entry) => entry.digest).map((entry) => entry.digest!),
        now: Date.now(),
      });
      return json(res, 200, {
        standups: records,
        today,
        nextStandupAt: nextStandupAt(Date.now(), company.fieldPackId),
      });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const body = await readBody(req);
      const at = isObject(body) && typeof body.scheduledFor === "number" && Number.isFinite(body.scheduledFor)
        ? body.scheduledFor
        : nextStandupAt(Date.now(), company.fieldPackId);
      if (at === null) return json(res, 400, { error: "no next standup time" });
      const record = standups.schedule(m[1]!, dayKey(at), at);
      return json(res, 201, { standup: record });
    }
    m = path.match(STANDUP_APPROVE);
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const record = standups.get(m[1]!, m[2]!);
      if (!record) return json(res, 404, { error: "no such standup" });
      const { drafts, messages } = draftsAndMessages(m[1]!);
      const digest = buildStandupDigest({
        company,
        departments: departments.list(m[1]!),
        drafts,
        messages,
        previousDigests: standups.list(m[1]!).filter((entry) => entry.digest).map((entry) => entry.digest!),
        now: Date.now(),
      });
      const ready = standups.markReady(m[1]!, m[2]!, digest);
      if ("error" in ready) return json(res, 400, { error: ready.error });
      const approved = standups.approve(m[1]!, m[2]!);
      if ("error" in approved) return json(res, 400, { error: approved.error });
      return json(res, 200, { standup: approved });
    }
    m = path.match(COMPANY_INBOX);
    if (m && method === "GET") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const { drafts, messages } = draftsAndMessages(m[1]!);
      return json(res, 200, {
        inbox: classifyCompanyInbox({
          companyId: m[1]!,
          departments: departments.list(m[1]!),
          drafts,
          messages,
          toolRequests: company.toolRequests.filter((entry) => entry.status === "open"),
          snoozed: inboxStore.state(),
          now: Date.now(),
        }),
      });
    }
    m = path.match(INBOX_ITEM);
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const itemId = decodeURIComponent(m[2]!);
      const action = m[3]!;
      if (action === "approve") {
        const parts = itemId.split(":");
        if (parts[0] !== "draft" || parts.length !== 3) return json(res, 400, { error: "only a draft can be approved" });
        const approved = comms.setDraftStatus(parts[1]!, parts[2]!, "approved");
        if ("error" in approved) return json(res, 400, { error: approved.error });
        return json(res, 200, { draft: approved });
      }
      if (action === "snooze") {
        const body = await readBody(req);
        const until = isObject(body) && typeof body.until === "number" && Number.isFinite(body.until) ? body.until : null;
        inboxStore.snooze(itemId, until);
        return json(res, 200, { snoozed: inboxStore.state() });
      }
      inboxStore.markDone(itemId);
      return json(res, 200, { snoozed: inboxStore.state() });
    }
    return PASS;
  };
}
