import { api } from "@/state/store";
import type { DepartmentHandoff, DepartmentRecord, DepartmentStatus, FieldPack } from "../../shared/departments.ts";

export interface FieldPackSummary {
  id: string;
  label: string;
  blurb: string;
  vocabulary: FieldPack["vocabulary"];
  departments: Array<{ name: string; goal: string; lead: string }>;
  kpis: FieldPack["kpis"];
  watchlist: string[];
}

export async function listFieldPacks(): Promise<FieldPackSummary[]> {
  const body = await api<{ fieldPacks?: FieldPackSummary[] }>("/api/field-packs", { background: true });
  return body.fieldPacks ?? [];
}

export async function getFieldPack(id: string): Promise<FieldPack> {
  const body = await api<{ fieldPack: FieldPack }>(`/api/field-packs/${encodeURIComponent(id)}`, { background: true });
  return body.fieldPack;
}

export async function listDepartments(companyId: string): Promise<DepartmentRecord[]> {
  const body = await api<{ departments?: DepartmentRecord[] }>(`/api/companies/${encodeURIComponent(companyId)}/departments`, { background: true });
  return body.departments ?? [];
}

export async function setDepartmentStatus(
  companyId: string,
  departmentId: string,
  input: { status?: DepartmentStatus; currentWork?: string },
): Promise<DepartmentRecord> {
  const body = await api<{ department: DepartmentRecord }>(
    `/api/companies/${encodeURIComponent(companyId)}/departments/${encodeURIComponent(departmentId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
  return body.department;
}

export async function handOffDepartmentWork(
  companyId: string,
  departmentId: string,
  input: { toDepartmentId: string; task: string; context?: string; files?: string[]; role?: string; checklistDone?: string[]; toolsUsed?: string[] },
): Promise<{ handoff: DepartmentHandoff; from: DepartmentRecord; to: DepartmentRecord }> {
  return api<{ handoff: DepartmentHandoff; from: DepartmentRecord; to: DepartmentRecord }>(
    `/api/companies/${encodeURIComponent(companyId)}/departments/${encodeURIComponent(departmentId)}/handoffs`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function completeDepartmentHandoff(
  companyId: string,
  departmentId: string,
  handoffId: string,
): Promise<DepartmentHandoff> {
  const body = await api<{ handoff: DepartmentHandoff }>(
    `/api/companies/${encodeURIComponent(companyId)}/departments/${encodeURIComponent(departmentId)}/handoffs/${encodeURIComponent(handoffId)}`,
    { method: "PATCH", body: JSON.stringify({ status: "done" }) },
  );
  return body.handoff;
}
