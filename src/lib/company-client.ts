import { api } from "@/state/store";
import type {
  CompanyActivateBody,
  CompanyCreateBody,
  CompanyRecord,
  CompanyToolRequest,
  CompanyToolRequestResolveBody,
  CompanyUpdateBody,
} from "../../shared/company.ts";
import type {
  WorkspaceActivityEvent,
  WorkspaceCommandResult,
  WorkspaceComment,
  WorkspaceCommentBody,
  WorkspaceFileContent,
  WorkspaceGitStatus,
  WorkspaceListing,
  WorkspaceProposalFile,
  WorkspaceProposalSummary,
  WorkspaceTerminalOutput,
  WorkspaceTerminalSession,
  WorkspaceTestRun,
} from "../../shared/workspace.ts";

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

export async function updateCompany(id: string, input: CompanyUpdateBody): Promise<CompanyRecord> {
  const body = await api<{ company: CompanyRecord }>(`/api/companies/${id}`, { method: "PATCH", body: JSON.stringify(input) });
  return body.company;
}

export async function listWorkspaceEntries(id: string, rel = ""): Promise<WorkspaceListing> {
  return api<WorkspaceListing>(`/api/companies/${encodeURIComponent(id)}/workspace?path=${encodeURIComponent(rel)}`, { background: true });
}

export async function readWorkspaceFile(id: string, rel: string): Promise<WorkspaceFileContent> {
  return api<WorkspaceFileContent>(`/api/companies/${encodeURIComponent(id)}/workspace/file?path=${encodeURIComponent(rel)}`, { background: true });
}

export async function listWorkspaceProposals(id: string): Promise<WorkspaceProposalSummary[]> {
  const body = await api<{ proposals?: WorkspaceProposalSummary[] }>(`/api/companies/${encodeURIComponent(id)}/workspace/proposals`, { background: true });
  return body.proposals ?? [];
}

export async function getWorkspaceProposal(id: string, proposalId: string): Promise<{ files: WorkspaceProposalFile[] }> {
  const body = await api<{ proposal?: { files: WorkspaceProposalFile[] } }>(`/api/companies/${encodeURIComponent(id)}/workspace/proposals/${encodeURIComponent(proposalId)}`, { background: true });
  return body.proposal ?? { files: [] };
}

export async function proposeWorkspaceChanges(id: string, files: WorkspaceProposalFile[]): Promise<{ proposalId: string; requestId: string }> {
  return api<{ proposalId: string; requestId: string }>(`/api/companies/${encodeURIComponent(id)}/workspace/propose`, {
    method: "POST",
    body: JSON.stringify({ files }),
  });
}

export async function getWorkspaceGitStatus(id: string): Promise<WorkspaceGitStatus> {
  return api<WorkspaceGitStatus>(`/api/companies/${encodeURIComponent(id)}/workspace/git-status`, { background: true });
}

export async function runWorkspaceTests(id: string): Promise<WorkspaceTestRun> {
  return api<WorkspaceTestRun>(`/api/companies/${encodeURIComponent(id)}/workspace/test-run`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function runWorkspaceCommand(id: string, command: string): Promise<WorkspaceCommandResult> {
  return api<WorkspaceCommandResult>(`/api/companies/${encodeURIComponent(id)}/workspace/run`, {
    method: "POST",
    body: JSON.stringify({ command }),
  });
}

export async function startTerminalSession(id: string): Promise<WorkspaceTerminalSession> {
  return api<WorkspaceTerminalSession>(`/api/companies/${encodeURIComponent(id)}/workspace/terminal/start`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function sendTerminalInput(id: string, sessionId: string, text: string): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>(`/api/companies/${encodeURIComponent(id)}/workspace/terminal/input`, {
    method: "POST",
    body: JSON.stringify({ sessionId, text }),
  });
}

export async function pollTerminalOutput(id: string, sessionId: string, after: number): Promise<WorkspaceTerminalOutput> {
  return api<WorkspaceTerminalOutput>(`/api/companies/${encodeURIComponent(id)}/workspace/terminal/output?sessionId=${encodeURIComponent(sessionId)}&after=${after}`);
}

export async function stopTerminalSession(id: string, sessionId: string): Promise<{ stopped: boolean }> {
  return api<{ stopped: boolean }>(`/api/companies/${encodeURIComponent(id)}/workspace/terminal/stop`, {
    method: "POST",
    body: JSON.stringify({ sessionId }),
  });
}

export async function listWorkspaceActivity(id: string): Promise<WorkspaceActivityEvent[]> {
  const body = await api<{ events?: WorkspaceActivityEvent[] }>(`/api/companies/${encodeURIComponent(id)}/workspace/activity`, { background: true });
  return body.events ?? [];
}

export async function listWorkspaceComments(id: string, proposalId: string): Promise<WorkspaceComment[]> {
  const body = await api<{ comments?: WorkspaceComment[] }>(`/api/companies/${encodeURIComponent(id)}/workspace/comments?proposalId=${encodeURIComponent(proposalId)}`, { background: true });
  return body.comments ?? [];
}

export async function addWorkspaceComment(id: string, input: WorkspaceCommentBody): Promise<WorkspaceComment> {
  const body = await api<{ comment: WorkspaceComment }>(`/api/companies/${encodeURIComponent(id)}/workspace/comments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  return body.comment;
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
