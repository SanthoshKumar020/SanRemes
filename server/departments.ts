// Departments live in one JSON file next to companies.json
// (`departments.json`): the team each company runs as, its staffed roles, and
// the handoffs between them.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type {
  DepartmentCreateBody,
  DepartmentHandoff,
  DepartmentHandoffBody,
  DepartmentRecord,
  DepartmentRole,
  DepartmentStatus,
  FieldPackId,
} from "../shared/departments.ts";
import { writeFileAtomic } from "./atomic.ts";
import { fieldPack, isFieldPackId } from "./field-packs/index.ts";
import { inboxAssignmentPart, placeInInbox, withinPath } from "./host/handoff-inbox.ts";

const FILE = "departments.json";
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const STATUSES: readonly DepartmentStatus[] = ["doing", "done", "blocked"];

export interface DepartmentStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  departments: DepartmentRecord[];
}

const emptyFile = (): StoredFile => ({ departments: [] });

const slug = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "department";

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string");

function isRole(value: unknown): value is DepartmentRole {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const role = value as Partial<DepartmentRole>;
  return typeof role.role === "string" && Boolean(role.role.trim())
    && typeof role.focus === "string"
    && typeof role.botTemplateId === "string" && Boolean(role.botTemplateId.trim())
    && isStrings(role.allowedTools) && isStrings(role.checklist) && isStrings(role.doneCriteria);
}

function isRecord(value: unknown): value is DepartmentRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<DepartmentRecord>;
  return typeof record.id === "string" && typeof record.companyId === "string"
    && typeof record.field === "string" && typeof record.name === "string"
    && typeof record.goal === "string" && typeof record.lead === "string"
    && typeof record.status === "string" && Array.isArray(record.roles)
    && Array.isArray(record.starterWorkflows) && Array.isArray(record.kpis) && Array.isArray(record.handoffs);
}

export class DepartmentStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: DepartmentStoreDeps) {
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
    const file = parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as StoredFile).departments)
      && (parsed as StoredFile).departments.every(isRecord)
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

  list(companyId: string): DepartmentRecord[] {
    return this.read().departments.filter((entry) => entry.companyId === companyId).map((entry) => structuredClone(entry));
  }

  get(companyId: string, id: string): DepartmentRecord | null {
    if (!ID.test(id)) return null;
    const found = this.read().departments.find((entry) => entry.companyId === companyId && entry.id === id);
    return found ? structuredClone(found) : null;
  }

  createForCompany(companyId: string, field: FieldPackId): DepartmentRecord[] | { error: string } {
    const pack = fieldPack(field);
    if (!pack) return { error: `unknown field pack: ${field}` };
    const at = this.now();
    const file = this.read();
    const created: DepartmentRecord[] = pack.departments.map((dept) => ({
      id: randomUUID(),
      companyId,
      field: pack.id,
      name: dept.name,
      goal: dept.goal,
      lead: dept.lead,
      status: "doing",
      currentWork: `${dept.starterWorkflow.name}: ${dept.starterWorkflow.steps[0] ?? ""}`.trim(),
      roles: structuredClone(dept.roles),
      starterWorkflows: [structuredClone(dept.starterWorkflow)],
      kpis: structuredClone(pack.kpis),
      handoffs: [],
      createdAt: at,
      updatedAt: at,
    }));
    file.departments.push(...created);
    this.write(file);
    return created.map((entry) => structuredClone(entry));
  }

  create(companyId: string, body: DepartmentCreateBody): DepartmentRecord | { error: string } {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { error: "name must be a non-empty string" };
    if (name.length > 100) return { error: "name must be at most 100 characters" };
    const goal = typeof body.goal === "string" ? body.goal.trim() : "";
    if (!goal) return { error: "goal must be a non-empty string" };
    if (!isFieldPackId(body.field)) return { error: "field must be a marketing-agency, saas, shop, clinic, restaurant, school or services pack" };
    if (body.roles !== undefined && (!Array.isArray(body.roles) || !body.roles.every(isRole))) {
      return { error: "roles must be a list of staffed roles" };
    }
    const at = this.now();
    const record: DepartmentRecord = {
      id: randomUUID(),
      companyId,
      field: body.field,
      name,
      goal,
      lead: typeof body.lead === "string" && body.lead.trim() ? body.lead.trim().slice(0, 100) : "Lead",
      status: "doing",
      roles: structuredClone(body.roles ?? []),
      starterWorkflows: structuredClone(body.starterWorkflows ?? []),
      kpis: structuredClone(body.kpis ?? []),
      handoffs: [],
      createdAt: at,
      updatedAt: at,
    };
    const file = this.read();
    file.departments.push(record);
    this.write(file);
    return structuredClone(record);
  }

  remove(companyId: string, id: string): DepartmentRecord | { error: string } {
    const file = this.read();
    const index = file.departments.findIndex((entry) => entry.companyId === companyId && entry.id === id);
    if (index === -1) return { error: "no such department" };
    const [removed] = file.departments.splice(index, 1);
    this.write(file);
    return structuredClone(removed!);
  }

  setStatus(
    companyId: string,
    id: string,
    body: { status?: DepartmentStatus; currentWork?: string },
  ): DepartmentRecord | { error: string } {
    const file = this.read();
    const record = file.departments.find((entry) => entry.companyId === companyId && entry.id === id);
    if (!record) return { error: "no such department" };
    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) return { error: "status must be doing, done or blocked" };
      record.status = body.status;
    }
    if (body.currentWork !== undefined) {
      if (typeof body.currentWork !== "string") return { error: "currentWork must be a string" };
      const work = body.currentWork.trim();
      if (work) record.currentWork = work.slice(0, 500);
      else delete record.currentWork;
    }
    record.updatedAt = this.now();
    this.write(file);
    return structuredClone(record);
  }

  /** Moves a task from one department to another. The sending role's
   * checklist must be finished and every tool it used must be one the role
   * may use; otherwise the handoff is refused with the missing items named.
   * Named files travel the way bot-to-bot files do: copied into the receiving
   * department's own folder, never pointed at the sender's folder. */
  async handoff(
    companyId: string,
    fromDepartmentId: string,
    body: DepartmentHandoffBody,
    workspaceRoot?: string | null,
  ): Promise<{ handoff: DepartmentHandoff; from: DepartmentRecord; to: DepartmentRecord } | { error: string }> {
    const file = this.read();
    const from = file.departments.find((entry) => entry.companyId === companyId && entry.id === fromDepartmentId);
    if (!from) return { error: "no such department" };
    const to = file.departments.find((entry) => entry.companyId === companyId && entry.id === body.toDepartmentId);
    if (!to) return { error: "no such target department" };
    if (to.id === from.id) return { error: "a department cannot hand off to itself" };
    const task = typeof body.task === "string" ? body.task.trim() : "";
    if (!task) return { error: "task must be a non-empty string" };
    if (task.length > 1000) return { error: "task must be at most 1000 characters" };
    if (body.role !== undefined) {
      const role = from.roles.find((entry) => entry.role === body.role);
      if (!role) return { error: `no role ${body.role} in ${from.name}` };
      const done = new Set((body.checklistDone ?? []).filter((entry) => typeof entry === "string"));
      const missing = role.checklist.filter((item) => !done.has(item));
      if (missing.length) return { error: `checklist incomplete: ${missing.join("; ")}` };
      const disallowed = (body.toolsUsed ?? []).filter((tool) => !role.allowedTools.includes(tool));
      if (disallowed.length) return { error: `${role.role} may not use: ${disallowed.join(", ")}` };
    }
    const names = (body.files ?? []).filter((entry) => typeof entry === "string" && entry.trim()).map((entry) => entry.trim());
    const id = randomUUID();
    const delivered: string[] = [];
    if (names.length) {
      if (!workspaceRoot) return { error: "files need a company workspace folder" };
      const root = resolve(workspaceRoot);
      const inboxRoot = join(root, "departments", slug(to.name));
      mkdirSync(inboxRoot, { recursive: true });
      for (const name of names) {
        const source = resolve(root, name);
        if (!withinPath(source, root)) return { error: `file stays inside the company folder: ${name}` };
        let stat;
        try {
          stat = statSync(source);
        } catch {
          return { error: `no such file: ${name}` };
        }
        if (!stat.isFile()) return { error: `not a file: ${name}` };
        try {
          delivered.push(await placeInInbox(
            { root: inboxRoot, fromPart: `dept-${slug(from.name)}`, assignmentPart: inboxAssignmentPart(id) },
            source,
            basename(name),
          ));
        } catch (error) {
          return { error: error instanceof Error ? error.message : `could not deliver ${name}` };
        }
      }
    }
    const at = this.now();
    const handoff: DepartmentHandoff = {
      id,
      at,
      task,
      ...(typeof body.context === "string" && body.context.trim() ? { context: body.context.trim().slice(0, 1000) } : {}),
      fromDepartmentId: from.id,
      fromDepartmentName: from.name,
      toDepartmentId: to.id,
      toDepartmentName: to.name,
      ...(body.role ? { role: body.role } : {}),
      ...(body.toolsUsed?.length ? { toolsUsed: [...body.toolsUsed] } : {}),
      files: names,
      deliveredFiles: delivered,
      status: "sent",
    };
    from.handoffs.push(handoff);
    to.handoffs.push({ ...handoff, status: "received" });
    from.updatedAt = at;
    to.updatedAt = at;
    this.write(file);
    return { handoff: structuredClone(handoff), from: structuredClone(from), to: structuredClone(to) };
  }

  completeHandoff(companyId: string, departmentId: string, handoffId: string): DepartmentHandoff | { error: string } {
    const file = this.read();
    const mine = file.departments.find((entry) => entry.companyId === companyId && entry.id === departmentId);
    if (!mine) return { error: "no such department" };
    const record = mine.handoffs.find((entry) => entry.id === handoffId);
    if (!record) return { error: "no such handoff" };
    if (record.status === "done") return structuredClone(record);
    const at = this.now();
    record.status = "done";
    mine.updatedAt = at;
    for (const other of file.departments) {
      if (other.companyId !== companyId || other.id === departmentId) continue;
      const twin = other.handoffs.find((entry) => entry.id === handoffId);
      if (twin) {
        twin.status = "done";
        other.updatedAt = at;
      }
    }
    this.write(file);
    return structuredClone(record);
  }
}
