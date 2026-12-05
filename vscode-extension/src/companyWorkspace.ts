// Pure helpers over the Bot API company results; no vscode import, so
// plain-Node tests cover them.
import type { CompanySummary, CompanyWorkspaceSummary } from "./botApi";

function normalizeFolder(folder: string): string {
  const cleaned = folder.replace(/\\/g, "/").replace(/\/+$/, "");
  return process.platform === "win32" ? cleaned.toLowerCase() : cleaned;
}

/** The company whose bound folder is the open editor folder, if any. */
export function matchCompanyForFolder(companies: CompanySummary[], folder: string | undefined): CompanySummary | undefined {
  if (!folder) return undefined;
  const wanted = normalizeFolder(folder);
  return companies.find((company) => company.workspaceRoot !== null && normalizeFolder(company.workspaceRoot) === wanted);
}

/** Plain text for the output channel: git state, pending proposals, recent activity. */
export function formatWorkspaceSummary(summary: CompanyWorkspaceSummary): string {
  const lines: string[] = [];
  const company = summary.company;
  lines.push(`${company.name} (${company.packId})`);
  lines.push(`Folder: ${company.workspaceRoot ?? "no folder bound yet"}`);
  const git = summary.gitStatus;
  if (git === null) lines.push("Git: unknown");
  else if (!git.isRepo) lines.push("Git: not a repository");
  else lines.push(`Git: ${git.branch ?? "?"}${git.dirty ? ` · ${git.changed ?? 0} changed` : " · clean"}`);
  const pending = summary.proposals.filter((proposal) => proposal.status === "pending");
  lines.push(pending.length === 0 ? "Proposals: none waiting" : `Proposals waiting: ${pending.length}`);
  for (const proposal of pending) {
    lines.push(`  - ${proposal.files.map((file) => file.path).join(", ")}`);
  }
  if (summary.activity.length === 0) lines.push("Activity: nothing yet");
  else {
    lines.push("Recent activity:");
    for (const event of summary.activity.slice(0, 10)) {
      lines.push(`  - ${event.actor} ${event.action} ${event.detail}`);
    }
  }
  return lines.join("\n");
}

/** Quick-pick rows for the pending proposals, newest first. */
export function pendingProposalRows(summary: CompanyWorkspaceSummary): Array<{ label: string; description: string; requestId: string }> {
  return [...summary.proposals]
    .filter((proposal) => proposal.status === "pending")
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((proposal) => ({
      label: proposal.files.map((file) => file.path).join(", "),
      description: "Waiting for review",
      requestId: proposal.requestId,
    }));
}
