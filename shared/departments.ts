// Departments are the working teams inside a company: one per field-pack
// entry, each with staffed roles, a starter workflow, and its own handoffs.
// A field pack is data, not a fork: the field decides the departments, the
// words the UI uses, and the numbers on Home.
export type FieldPackId =
  | "marketing-agency"
  | "saas"
  | "shop"
  | "clinic"
  | "restaurant"
  | "school"
  | "services";

export type DepartmentStatus = "doing" | "done" | "blocked";

/** One seat in a department, bound to a bot template with the tools it may
 * use, the checklist it must finish, and what counts as done. A role with no
 * bot template is unstaffed: it shows as such and takes no handoffs. */
export interface DepartmentRole {
  role: string;
  focus: string;
  botTemplateId: string;
  allowedTools: string[];
  checklist: string[];
  doneCriteria: string[];
}

export interface DepartmentWorkflow {
  name: string;
  steps: string[];
}

export interface DepartmentKpi {
  label: string;
  hint: string;
}

export type DepartmentHandoffStatus = "sent" | "received" | "done";

/** Work that moved from one department to another, with its files and
 * context. The same record is kept on both departments, so either side can
 * see where the work came from and where it went. */
export interface DepartmentHandoff {
  id: string;
  at: number;
  task: string;
  context?: string;
  fromDepartmentId: string;
  fromDepartmentName: string;
  toDepartmentId: string;
  toDepartmentName: string;
  role?: string;
  toolsUsed?: string[];
  files: string[];
  deliveredFiles: string[];
  status: DepartmentHandoffStatus;
}

export interface DepartmentRecord {
  id: string;
  companyId: string;
  field: FieldPackId;
  name: string;
  goal: string;
  lead: string;
  status: DepartmentStatus;
  currentWork?: string;
  roles: DepartmentRole[];
  starterWorkflows: DepartmentWorkflow[];
  kpis: DepartmentKpi[];
  handoffs: DepartmentHandoff[];
  createdAt: number;
  updatedAt: number;
}

export interface DepartmentCreateBody {
  name: string;
  goal: string;
  field: FieldPackId;
  lead?: string;
  roles?: DepartmentRole[];
  starterWorkflows?: DepartmentWorkflow[];
  kpis?: DepartmentKpi[];
}

export interface DepartmentStatusBody {
  status?: DepartmentStatus;
  currentWork?: string;
}

export interface DepartmentHandoffBody {
  toDepartmentId: string;
  task: string;
  context?: string;
  files?: string[];
  role?: string;
  checklistDone?: string[];
  toolsUsed?: string[];
}

export interface FieldPackVocabulary {
  customer: string;
  customerPlural: string;
  unit: string;
  unitPlural: string;
  money: string;
}

export interface FieldPackDepartment {
  name: string;
  goal: string;
  lead: string;
  roles: DepartmentRole[];
  starterWorkflow: DepartmentWorkflow;
}

export interface FieldPack {
  id: FieldPackId;
  label: string;
  blurb: string;
  vocabulary: FieldPackVocabulary;
  departments: FieldPackDepartment[];
  kpis: DepartmentKpi[];
  watchlist: string[];
}
