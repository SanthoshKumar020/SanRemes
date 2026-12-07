import { api } from "@/state/store";
import type { CompanyCockpit, CompanyInboxView, StandupDigest, StandupRecord } from "../../shared/company-cockpit.ts";

export async function getCompanyCockpit(companyId: string): Promise<CompanyCockpit> {
  const body = await api<{ cockpit: CompanyCockpit }>(`/api/companies/${encodeURIComponent(companyId)}/cockpit`, { background: true });
  return body.cockpit;
}

export async function listStandups(companyId: string): Promise<{ standups: StandupRecord[]; today: StandupDigest; nextStandupAt: number | null }> {
  return api<{ standups: StandupRecord[]; today: StandupDigest; nextStandupAt: number | null }>(
    `/api/companies/${encodeURIComponent(companyId)}/standups`, { background: true },
  );
}

export async function scheduleStandup(companyId: string, scheduledFor?: number): Promise<StandupRecord> {
  const body = await api<{ standup: StandupRecord }>(`/api/companies/${encodeURIComponent(companyId)}/standups`, {
    method: "POST",
    body: JSON.stringify(scheduledFor !== undefined ? { scheduledFor } : {}),
  });
  return body.standup;
}

export async function approveStandup(companyId: string, standupId: string): Promise<StandupRecord> {
  const body = await api<{ standup: StandupRecord }>(
    `/api/companies/${encodeURIComponent(companyId)}/standups/${encodeURIComponent(standupId)}/approve`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return body.standup;
}

export async function getCompanyInbox(companyId: string): Promise<CompanyInboxView> {
  const body = await api<{ inbox: CompanyInboxView }>(`/api/companies/${encodeURIComponent(companyId)}/company-inbox`, { background: true });
  return body.inbox;
}

export async function triageInboxItem(
  companyId: string,
  itemId: string,
  action: "snooze" | "done" | "approve",
  until?: number | null,
): Promise<void> {
  await api(`/api/companies/${encodeURIComponent(companyId)}/company-inbox/${encodeURIComponent(itemId)}/${action}`, {
    method: "POST",
    body: JSON.stringify(action === "snooze" ? { until: until ?? null } : {}),
  });
}
