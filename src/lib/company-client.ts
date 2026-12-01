import { api } from "@/state/store";
import type {
  CompanyActivateBody,
  CompanyCreateBody,
  CompanyRecord,
  CompanyToolRequest,
  CompanyToolRequestResolveBody,
} from "../../shared/company.ts";

export async function listCompanies(): Promise<CompanyRecord[]> {
  const body = await api<{ companies?: CompanyRecord[] }>("/api/companies", { background: true });
  return body.companies ?? [];
}

export async function createCompany(input: CompanyCreateBody): Promise<CompanyRecord> {
  const body = await api<{ company: CompanyRecord }>("/api/companies", { method: "POST", body: JSON.stringify(input) });
  return body.company;
}

export async function acceptCompany(id: string): Promise<CompanyRecord> {
  const body = await api<{ company: CompanyRecord }>(`/api/companies/${id}/accept`, { method: "POST", body: JSON.stringify({}) });
  return body.company;
}

export async function activateCompany(id: string, input: CompanyActivateBody): Promise<CompanyRecord> {
  const body = await api<{ company: CompanyRecord }>(`/api/companies/${id}/activate`, { method: "POST", body: JSON.stringify(input) });
  return body.company;
}

export async function raiseToolRequest(
  id: string,
  input: { botId: string; app: string; appLabel?: string; purpose: string; threadId?: string },
): Promise<CompanyToolRequest> {
  const body = await api<{ request: CompanyToolRequest }>(`/api/companies/${id}/tool-requests`, { method: "POST", body: JSON.stringify(input) });
  return body.request;
}

export async function resolveToolRequest(id: string, requestId: string, input: CompanyToolRequestResolveBody): Promise<CompanyRecord> {
  const body = await api<{ company: CompanyRecord }>(`/api/companies/${id}/tool-requests/${requestId}/resolve`, { method: "POST", body: JSON.stringify(input) });
  return body.company;
}

export async function revokeCompanyConnection(id: string, app: string): Promise<CompanyRecord> {
  const body = await api<{ company: CompanyRecord }>(`/api/companies/${id}/connections/${app}/revoke`, { method: "POST", body: JSON.stringify({}) });
  return body.company;
}

/** The existing connect flow for one app: returns the sign-in URL the person
 * opens. Nothing here takes a password; the app's own OAuth page does. */
export async function connectAppUrl(slug: string): Promise<string> {
  const body = await api<{ url?: string }>(`/api/connectors/${encodeURIComponent(slug)}/authorize`, { method: "POST", body: JSON.stringify({}) });
  if (!body.url) throw new Error("no sign-in URL returned");
  return body.url;
}
