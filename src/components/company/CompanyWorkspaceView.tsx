import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Code, FileText, Folder, FolderOpen, Pencil, X } from "lucide-react";
import type { CompanyRecord } from "../../../shared/company";
import type { WorkspaceFileContent, WorkspaceListing, WorkspaceProposalFile, WorkspaceProposalStatus, WorkspaceProposalSummary } from "../../../shared/workspace";
import { lineDiff, MAX_DIFF_LINES } from "../../../shared/line-diff";
import { getWorkspaceProposal, listWorkspaceEntries, listWorkspaceProposals, proposeWorkspaceChanges, readWorkspaceFile, updateCompany } from "@/lib/company-client";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";

const PROPOSAL_STATUS_KEY: Record<WorkspaceProposalStatus, "workspace.pending" | "workspace.approved" | "workspace.denied" | "workspace.expired"> = {
  pending: "workspace.pending",
  approved: "workspace.approved",
  denied: "workspace.denied",
  expired: "workspace.expired",
};

/** One proposed file, as a line diff against what is on disk now: what the
 * person approves is exactly the change shown here. */
function ProposalFileDiff({ companyId, file }: { companyId: string; file: WorkspaceProposalFile }) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    readWorkspaceFile(companyId, file.path)
      .then((found) => { if (!cancelled) setCurrent(found.content); })
      .catch(() => { if (!cancelled) setCurrent(""); });
    return () => { cancelled = true; };
  }, [companyId, file.path]);
  if (current === null) return <p className="text-[12px] leading-4 text-ink-tertiary">{t("workspace.loading")}</p>;
  const lines = lineDiff(current, file.newContent);
  const shown = lines.slice(0, MAX_DIFF_LINES);
  return (
    <div>
      <p className="flex items-center gap-2 text-[13px] leading-[18px] text-ink">
        <FileText size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <span dir="auto" className="min-w-0 truncate font-mono text-[12px]">{file.path}</span>
        <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">
          {t(file.expectedSha256 === null ? "workspace.newFile" : "workspace.updateFile")}
        </span>
      </p>
      <pre dir="auto" className="mt-1 max-h-64 overflow-auto rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] leading-5 text-ink">
        {shown.map((line, index) => (
          <span key={index} className={`block whitespace-pre-wrap ${line.startsWith("+") ? "bg-success/10 text-ink" : line.startsWith("-") ? "bg-danger/10 text-ink" : "text-ink-secondary"}`}>
            {line || " "}
          </span>
        ))}
        {lines.length > shown.length && <span className="block text-ink-tertiary">{t("workspace.diffTruncated", { count: lines.length - shown.length })}</span>}
      </pre>
    </div>
  );
}

/** One staged proposal: its files as diffs, and Approve / Reject while it is
 * pending. Answering goes through the same card answer as Needs you. */
function ProposalRow({ company, summary, onDecided }: { company: CompanyRecord; summary: WorkspaceProposalSummary; onDecided: () => void }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<{ files: WorkspaceProposalFile[] } | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState("");
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && !detail) {
      try {
        setDetail(await getWorkspaceProposal(company.id, summary.proposalId));
      } catch {
        setError(t("workspace.loadError"));
      }
    }
  };
  const decide = (behavior: "allow" | "deny") => {
    setDeciding(true);
    setError("");
    dispatch({
      type: "decideRequest",
      threadId: summary.threadId,
      requestId: summary.requestId,
      behavior,
      ...(behavior === "deny" ? { message: "Denied by the user." } : {}),
      onError: (message: string) => { setError(message); setDeciding(false); },
    });
    window.setTimeout(() => { onDecided(); setDeciding(false); }, 1200);
  };
  return (
    <li className="rounded-lg border border-hairline bg-card px-3 py-2">
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} onClick={() => void toggle()}
          className="min-w-0 flex-1 truncate text-left text-[13px] leading-[18px] text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
          {summary.files.map((file) => file.path).join(", ")}
        </button>
        <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">{t(PROPOSAL_STATUS_KEY[summary.status] ?? "workspace.pending")}</span>
      </div>
      {open && (
        <div className="mt-2 flex flex-col gap-3">
          {error && <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>}
          {detail ? detail.files.map((file) => <ProposalFileDiff key={file.path} companyId={company.id} file={file} />) : !error && (
            <p className="text-[12px] leading-4 text-ink-tertiary">{t("workspace.loadError")}</p>
          )}
          {summary.status === "pending" && (
            <div className="flex gap-2">
              <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={deciding} onClick={() => decide("allow")}>
                {t("workspace.approve")}
              </button>
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={deciding} onClick={() => decide("deny")}>
                {t("workspace.reject")}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** A company's workspace: its bound folder as a file tree, one open file with
 * edit-and-propose, and the staged change proposals waiting on the person. */
export function CompanyWorkspaceView({ company, onChanged }: { company: CompanyRecord; onChanged?: (next: CompanyRecord) => void }) {
  const [rel, setRel] = useState("");
  const [listing, setListing] = useState<WorkspaceListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openFile, setOpenFile] = useState<WorkspaceFileContent | null>(null);
  const [fileError, setFileError] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  const [proposeError, setProposeError] = useState("");
  const [proposals, setProposals] = useState<WorkspaceProposalSummary[]>([]);
  const [savingFolder, setSavingFolder] = useState(false);
  const [folderError, setFolderError] = useState("");
  const [vscodeError, setVscodeError] = useState("");

  const load = useCallback(async (folder: string) => {
    setLoading(true);
    setError("");
    try {
      setListing(await listWorkspaceEntries(company.id, folder));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("workspace.loadError"));
      setListing(null);
    } finally {
      setLoading(false);
    }
  }, [company.id]);
  const loadProposals = useCallback(async () => {
    try {
      setProposals(await listWorkspaceProposals(company.id));
    } catch {
      setProposals([]);
    }
  }, [company.id]);
  useEffect(() => { void load(rel); }, [load, rel]);
  useEffect(() => { void loadProposals(); }, [loadProposals]);

  const open = async (fileRel: string) => {
    setFileError("");
    setDraft(null);
    try {
      setOpenFile(await readWorkspaceFile(company.id, fileRel));
    } catch (cause) {
      setFileError(cause instanceof Error ? cause.message : t("workspace.fileError"));
      setOpenFile(null);
    }
  };
  const propose = async () => {
    if (!openFile || draft === null) return;
    setProposing(true);
    setProposeError("");
    try {
      await proposeWorkspaceChanges(company.id, [{ path: openFile.rel, expectedSha256: openFile.sha256, newContent: draft }]);
      setDraft(null);
      setOpenFile({ ...openFile, content: draft });
      void loadProposals();
    } catch (cause) {
      setProposeError(cause instanceof Error ? cause.message : t("workspace.proposeError"));
    } finally {
      setProposing(false);
    }
  };
  const changeFolder = async () => {
    const chosen = await window.ogb?.pickFolder?.(company.workspaceRoot);
    if (!chosen) return;
    setSavingFolder(true);
    setFolderError("");
    try {
      const next = await updateCompany(company.id, { workspaceRoot: chosen });
      onChanged?.(next);
      setRel("");
      setOpenFile(null);
      void load("");
      void loadProposals();
    } catch (cause) {
      setFolderError(cause instanceof Error ? cause.message : t("workspace.loadError"));
    } finally {
      setSavingFolder(false);
    }
  };
  const openInVsCode = async () => {
    if (!company.workspaceRoot) return;
    setVscodeError("");
    const result = await window.ogb?.openInVsCode?.(company.workspaceRoot);
    if (result && result !== "opened") setVscodeError(t("workspace.vscodeFailed"));
  };

  const segments = rel ? rel.split("/") : [];
  if (!company.workspaceRoot) {
    return <p className="px-1 py-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.noFolder")}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p dir="auto" title={company.workspaceRoot} className="truncate font-mono text-[12px] leading-4 text-ink-secondary">{company.workspaceRoot}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {window.ogb?.openFolder && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void window.ogb?.openFolder?.(company.workspaceRoot!)}>
              <FolderOpen size={14} aria-hidden="true" />{t("workspace.openFolder")}
            </button>
          )}
          {window.ogb?.openInVsCode && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void openInVsCode()}>
              <Code size={14} aria-hidden="true" />{t("workspace.openInVsCode")}
            </button>
          )}
          {window.ogb?.pickFolder && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={savingFolder} onClick={() => void changeFolder()}>
              {savingFolder ? t("company.folderSaving") : t("workspace.changeFolder")}
            </button>
          )}
        </div>
        {(folderError || vscodeError) && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{folderError || vscodeError}</p>}
      </div>

      <section aria-label={t("workspace.files")}>
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.files")}</h3>
        <nav aria-label={t("workspace.files")} className="mt-1 flex flex-wrap items-center gap-1 text-[12px] leading-4 text-ink-secondary">
          <button type="button" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" onClick={() => setRel("")}>
            {company.name}
          </button>
          {segments.map((segment, index) => (
            <span key={index} className="flex items-center gap-1">
              <ChevronRight size={12} aria-hidden="true" />
              <button type="button" className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                onClick={() => setRel(segments.slice(0, index + 1).join("/"))}>
                {segment}
              </button>
            </span>
          ))}
        </nav>
        {loading ? (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-tertiary">{t("workspace.loadError")}</p>
        ) : error ? (
          <p role="alert" className="mt-2 text-[13px] leading-[18px] text-danger">{error}</p>
        ) : listing && listing.entries.length === 0 ? (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.empty")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {listing?.entries.map((entry) => (
              <li key={entry.rel}>
                <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] leading-[18px] text-ink hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                  onClick={() => { if (entry.kind === "dir") setRel(entry.rel); else void open(entry.rel); }}>
                  {entry.kind === "dir" ? <Folder size={15} aria-hidden="true" className="shrink-0 text-ink-secondary" /> : <FileText size={15} aria-hidden="true" className="shrink-0 text-ink-secondary" />}
                  <span dir="auto" className="min-w-0 flex-1 truncate">{entry.name}</span>
                  {entry.kind === "file" && entry.size !== undefined && <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">{entry.size} B</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {openFile && (
        <section aria-label={openFile.rel}>
          <div className="flex items-center justify-between gap-2">
            <h3 dir="auto" className="min-w-0 truncate font-mono text-[13px] font-medium leading-[18px] text-ink">{openFile.rel}</h3>
            <div className="flex shrink-0 gap-1">
              {draft === null ? (
                <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => setDraft(openFile.content)}>
                  <Pencil size={14} aria-hidden="true" />{t("workspace.editFile")}
                </button>
              ) : (
                <>
                  <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={proposing} onClick={() => void propose()}>
                    {t("workspace.proposeChange")}
                  </button>
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => setDraft(null)}>
                    <X size={14} aria-hidden="true" />{t("workspace.cancelEdit")}
                  </button>
                </>
              )}
            </div>
          </div>
          {fileError && <p role="alert" className="mt-1 text-[12px] leading-4 text-danger">{fileError}</p>}
          {proposeError && <p role="alert" className="mt-1 text-[12px] leading-4 text-danger">{proposeError}</p>}
          {draft === null ? (
            <pre dir="auto" className="mt-2 max-h-80 overflow-auto rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] leading-5 text-ink">{openFile.content || " "}</pre>
          ) : (
            <textarea dir="auto" aria-label={openFile.rel} value={draft} rows={12} onChange={(event) => setDraft(event.target.value)}
              className="mt-2 w-full rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] leading-5 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
          )}
        </section>
      )}

      <section aria-label={t("workspace.proposals")}>
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.proposals")}</h3>
        {proposals.length === 0 ? (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.noProposals")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {proposals.map((summary) => (
              <ProposalRow key={summary.proposalId} company={company} summary={summary} onDecided={() => void loadProposals()} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
