import { api } from "@/state/store";
import type { CompanyDeployment, CompanyRecord } from "../../shared/company.ts";
import type { GitHubRepo, IntegrationsHubState, VercelDeployment, VercelProject, VercelUser } from "../../shared/integrations.ts";

export async function getIntegrationsHub(): Promise<IntegrationsHubState> {
  return api<IntegrationsHubState>("/api/integrations", { background: true });
}

export async function connectVercel(token: string): Promise<{ connected: boolean; user?: VercelUser }> {
  return api<{ connected: boolean; user?: VercelUser }>("/api/integrations/vercel/connect", { method: "POST", body: JSON.stringify({ token }) });
}

export async function disconnectVercel(): Promise<{ connected: boolean }> {
  return api<{ connected: boolean }>("/api/integrations/vercel/disconnect", { method: "POST", body: JSON.stringify({}) });
}

export async function listVercelProjects(): Promise<VercelProject[]> {
  const body = await api<{ projects?: VercelProject[] }>("/api/integrations/vercel/projects", { background: true });
  return body.projects ?? [];
}

export async function listVercelDeployments(): Promise<VercelDeployment[]> {
  const body = await api<{ deployments?: VercelDeployment[] }>("/api/integrations/vercel/deployments", { background: true });
  return body.deployments ?? [];
}

export async function getGitHubStatus(): Promise<{ signedIn: boolean; account?: string | null; detail: string }> {
  return api<{ signedIn: boolean; account?: string | null; detail: string }>("/api/integrations/github/status", { background: true });
}

export async function listGitHubRepos(): Promise<GitHubRepo[]> {
  const body = await api<{ repos?: GitHubRepo[] }>("/api/integrations/github/repos", { background: true });
  return body.repos ?? [];
}

export async function connectGitHub(token: string): Promise<{ connected: boolean; account?: string }> {
  return api<{ connected: boolean; account?: string }>("/api/integrations/github/connect", { method: "POST", body: JSON.stringify({ token }) });
}

export async function disconnectGitHub(): Promise<{ connected: boolean }> {
  return api<{ connected: boolean }>("/api/integrations/github/disconnect", { method: "POST", body: JSON.stringify({}) });
}

export async function deployCompany(companyId: string, input: { source: "workspace" | "repo"; repo?: string; projectName?: string }): Promise<{ deployment: CompanyDeployment; company: CompanyRecord }> {
  return api<{ deployment: CompanyDeployment; company: CompanyRecord }>(
    `/api/companies/${encodeURIComponent(companyId)}/deployments`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function listCompanyDeployments(companyId: string): Promise<CompanyDeployment[]> {
  const body = await api<{ deployments?: CompanyDeployment[] }>(`/api/companies/${encodeURIComponent(companyId)}/deployments`, { background: true });
  return body.deployments ?? [];
}

export async function refreshCompanyDeployment(companyId: string, deploymentId: string): Promise<CompanyDeployment> {
  const body = await api<{ deployment: CompanyDeployment }>(
    `/api/companies/${encodeURIComponent(companyId)}/deployments/${encodeURIComponent(deploymentId)}`,
    { background: true },
  );
  return body.deployment;
}
