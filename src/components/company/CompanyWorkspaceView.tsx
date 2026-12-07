import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Code, FileText, Folder, FolderOpen, GitBranch, MessageSquarePlus, Pencil, Play, X } from "lucide-react";
import type { CompanyRecord } from "../../../shared/company";
import type { WorkspaceActivityEvent, WorkspaceCommandResult, WorkspaceComment, WorkspaceFileContent, WorkspaceGitStatus, WorkspaceListing, WorkspaceProposalFile, WorkspaceProposalStatus, WorkspaceProposalSummary, WorkspaceTestRun } from "../../../shared/workspace";
import { lineDiff, MAX_DIFF_LINES } from "../../../shared/line-diff";
import { addWorkspaceComment, getWorkspaceGitStatus, listWorkspaceActivity, listWorkspaceComments, listWorkspaceEntries, listWorkspaceProposals, proposeWorkspaceChanges, readWorkspaceFile, runWorkspaceCommand, runWorkspaceTests, updateCompany, getWorkspaceProposal } from "@/lib/company-client";
import { vscodeOpenError, type VsCodeStatus } from "@/lib/vscode-open";
import { t } from "@/lib/i18n";
import { relativeTime } from "@/lib/memory";
import { useStore } from "@/state/store";
import { ExpandableText } from "./ExpandableText";
import { DepartmentsView } from "./DepartmentsView";
import { LiveWorkerPanel } from "./LiveWorkerPanel";
import { WorkspaceStatusBar } from "./WorkspaceStatusBar";
import { WorkspaceTerminalDock } from "./WorkspaceTerminalDock";

const PROPOSAL_STATUS_KEY: Record<WorkspaceProposalStatus, "workspace.pending" | "workspace.approved" | "workspace.denied" | "workspace.expired"> = {
  pending: "workspace.pending",
  approved: "workspace.approved",
  denied: "workspace.denied",
  expired: "workspace.expired",
};

const ACTIVITY_KEY: Record<WorkspaceActivityEvent["action"], "workspace.activityViewed" | "workspace.activityOpenedProposal" | "workspace.activityProposed" | "workspace.activityDecided" | "workspace.activityRanTests" | "workspace.activityRanCommand" | "workspace.activityCommented"> = {
  viewed: "workspace.activityViewed",
  "opened-proposal": "workspace.activityOpenedProposal",
  proposed: "workspace.activityProposed",
  decided: "workspace.activityDecided",
  "ran-tests": "workspace.activityRanTests",
  "ran-command": "workspace.activityRanCommand",
  commented: "workspace.activityCommented",
};

/** The new-file line number each diff line lands on, or null for a removed
 * line: comments attach to the new file, so removed lines take none. */
function diffLineNumbers(lines: string[]): Array<number | null> {
  let next = 0;
  return lines.map((line) => {
    if (line.startsWith("-")) return null;
    next += 1;
    return next;
  });
}

/** One proposed file, as a line diff against what is on disk now: what the
 * person approves is exactly the change shown here. Each added or unchanged
 * line takes a comment, which is also posted into the room thread. */
function ProposalFileDiff({ companyId, proposalId, file }: { companyId: string; proposalId: string; file: WorkspaceProposalFile }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [comments, setComments] = useState<WorkspaceComment[]>([]);
  const [commentingLine, setCommentingLine] = useState<number | null>(null);
  const [commentText, setCommentText] = useState("");
  const [commentError, setCommentError] = useState("");
  const [commenting, setCommenting] = useState(false);
  useEffect(() => {
    let cancelled = false;
    readWorkspaceFile(companyId, file.path)
      .then((found) => { if (!cancelled) setCurrent(found.content); })
      .catch(() => { if (!cancelled) setCurrent(""); });
    listWorkspaceComments(companyId, proposalId)
      .then((found) => { if (!cancelled) setComments(found); })
      .catch(() => { if (!cancelled) setComments([]); });
    return () => { cancelled = true; };
  }, [companyId, proposalId, file.path]);
  if (current === null) return <p className="text-[12px] leading-4 text-ink-tertiary">{t("workspace.loading")}</p>;
  const lines = lineDiff(current, file.newContent);
  const shown = lines.slice(0, MAX_DIFF_LINES);
  const numbers = diffLineNumbers(shown);
  const submitComment = async () => {
    if (commentingLine === null || !commentText.trim()) return;
    setCommenting(true);
    setCommentError("");
    try {
      const added = await addWorkspaceComment(companyId, { proposalId, path: file.path, line: commentingLine, text: commentText.trim() });
      setComments((prev) => [...prev, added]);
      setCommentText("");
      setCommentingLine(null);
    } catch {
      setCommentError(t("workspace.commentError"));
    } finally {
      setCommenting(false);
    }
  };
  return (
    <div>
      <p className="flex items-center gap-2 text-[13px] leading-[18px] text-ink">
        <FileText size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <span dir="auto" className="min-w-0 truncate font-mono text-[12px]">{file.path}</span>
        <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">
          {t(file.expectedSha256 === null ? "workspace.newFile" : "workspace.updateFile")}
        </span>
      </p>
      <div className="mt-1 max-h-64 overflow-auto rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] leading-5 text-ink">
        {shown.map((line, index) => {
          const lineNo = numbers[index] ?? null;
          const lineComments = lineNo === null ? [] : comments.filter((comment) => comment.path === file.path && comment.line === lineNo);
          return (
            <div key={index}>
              <div className={`group flex items-start gap-1 whitespace-pre-wrap ${line.startsWith("+") ? "bg-success/10 text-ink" : line.startsWith("-") ? "bg-danger/10 text-ink" : "text-ink-secondary"}`}>
                <span className="min-w-0 flex-1">{line || " "}</span>
                {lineNo !== null && (
                  <button type="button" aria-label={t("workspace.commentOnLine", { line: lineNo })}
                    className="shrink-0 rounded-md p-0.5 text-ink-tertiary opacity-0 hover:bg-ink/[0.06] hover:text-ink focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus group-hover:opacity-100 touch:opacity-100"
                    onClick={() => { setCommentingLine(lineNo); setCommentText(""); setCommentError(""); }}>
                    <MessageSquarePlus size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              {lineComments.map((comment) => (
                <p key={comment.id} dir="auto" className="border-l-2 border-hairline py-1 pl-2 font-sans text-[12px] leading-4 text-ink-secondary">
                  <span className="font-medium text-ink">{comment.author}</span> · {comment.text} · {relativeTime(comment.createdAt)}
                </p>
              ))}
            </div>
          );
        })}
        {lines.length > shown.length && <span className="block text-ink-tertiary">{t("workspace.diffTruncated", { count: lines.length - shown.length })}</span>}
      </div>
      {commentingLine !== null && (
        <div className="mt-2 flex flex-col gap-2">
          <label htmlFor={`comment-${proposalId}-${commentingLine}`} className="text-[12px] leading-4 text-ink-secondary">
            {t("workspace.commentOnLine", { line: commentingLine })}
          </label>
          <input id={`comment-${proposalId}-${commentingLine}`} dir="auto" value={commentText} autoFocus
            placeholder={t("workspace.commentPlaceholder")} disabled={commenting}
            onChange={(event) => setCommentText(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void submitComment(); }}
            className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 font-sans text-[13px] leading-[18px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
          {commentError && <p role="alert" className="text-[12px] leading-4 text-danger">{commentError}</p>}
          <div className="flex gap-2">
            <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={commenting || !commentText.trim()} onClick={() => void submitComment()}>
              {t("workspace.addComment")}
            </button>
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => { setCommentingLine(null); setCommentText(""); }}>
              {t("workspace.cancelEdit")}
            </button>
          </div>
        </div>
      )}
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
          {detail ? detail.files.map((file) => <ProposalFileDiff key={file.path} companyId={company.id} proposalId={summary.proposalId} file={file} />) : !error && (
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
  const [vscodeStatus, setVscodeStatus] = useState<VsCodeStatus | null>(null);
  const [gitStatus, setGitStatus] = useState<WorkspaceGitStatus | null>(null);
  const [activity, setActivity] = useState<WorkspaceActivityEvent[]>([]);
  const [testRun, setTestRun] = useState<WorkspaceTestRun | null>(null);
  const [testRunning, setTestRunning] = useState(false);
  const [testError, setTestError] = useState("");
  const [command, setCommand] = useState("");
  const [commandRunning, setCommandRunning] = useState(false);
  const [commandError, setCommandError] = useState("");
  const [runs, setRuns] = useState<WorkspaceCommandResult[]>([]);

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
  const loadGitStatus = useCallback(async () => {
    try {
      setGitStatus(await getWorkspaceGitStatus(company.id));
    } catch {
      setGitStatus(null);
    }
  }, [company.id]);
  const loadActivity = useCallback(async () => {
    try {
      setActivity(await listWorkspaceActivity(company.id));
    } catch {
      setActivity([]);
    }
  }, [company.id]);
  useEffect(() => { void load(rel); }, [load, rel]);
  useEffect(() => { void loadProposals(); }, [loadProposals]);
  useEffect(() => { void loadGitStatus(); }, [loadGitStatus]);
  useEffect(() => { void loadActivity(); }, [loadActivity]);
  useEffect(() => {
    const timer = window.setInterval(() => { void loadActivity(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [loadActivity]);
  useEffect(() => {
    let cancelled = false;
    void window.ogb?.vscodeStatus?.()
      .then((found) => { if (!cancelled && found) setVscodeStatus(found); })
      .catch(() => { if (!cancelled) setVscodeStatus(null); });
    return () => { cancelled = true; };
  }, []);

  const refreshAfterDecision = useCallback(() => {
    void loadProposals();
    void loadGitStatus();
    void loadActivity();
  }, [loadActivity, loadGitStatus, loadProposals]);

  const runTests = async () => {
    setTestRunning(true);
    setTestError("");
    try {
      const found = await runWorkspaceTests(company.id);
      setTestRun(found);
      const result = found.result;
      if (result) setRuns((prev) => [result, ...prev].slice(0, 50));
      void loadActivity();
      void loadGitStatus();
    } catch (cause) {
      setTestError(cause instanceof Error ? cause.message : t("workspace.testFailed"));
    } finally {
      setTestRunning(false);
    }
  };
  const runCommand = async () => {
    if (!command.trim()) return;
    const text = command.trim();
    setCommandRunning(true);
    setCommandError("");
    try {
      const result = await runWorkspaceCommand(company.id, text);
      setRuns((prev) => [result, ...prev].slice(0, 50));
      setCommand("");
      void loadActivity();
      void loadGitStatus();
    } catch (cause) {
      setCommandError(cause instanceof Error ? cause.message : t("workspace.runFailed"));
    } finally {
      setCommandRunning(false);
    }
  };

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
      void loadGitStatus();
      void loadActivity();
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
      void loadGitStatus();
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
    if (!result) return;
    setVscodeError(vscodeOpenError(result, t));
    if (result.status === "opened" && result.foundAt) {
      setVscodeStatus({ found: true, source: result.resolvedFrom ?? "path", path: result.foundAt });
    } else if (result.status === "not-installed") {
      setVscodeStatus({ found: false, source: null, path: null });
    }
  };

  const segments = rel ? rel.split("/") : [];
  if (!company.workspaceRoot) {
    return <p className="px-1 py-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.noFolder")}</p>;
  }
  const gitLine = gitStatus === null ? null : !gitStatus.isRepo ? t("workspace.gitNotRepo") : [
    gitStatus.branch ?? "",
    gitStatus.dirty ? t("workspace.gitDirty", { count: gitStatus.changed ?? 0 }) : t("workspace.gitClean"),
    ...(gitStatus.ahead ? [t("workspace.gitAhead", { count: gitStatus.ahead })] : []),
    ...(gitStatus.behind ? [t("workspace.gitBehind", { count: gitStatus.behind })] : []),
  ].filter(Boolean).join(" · ");
  const pendingApprovals = proposals.filter((summary) => summary.status === "pending").length;
  const vscodeAvailable = Boolean(window.ogb?.openInVsCode);
  return (
    <div className="flex min-h-[480px] flex-col overflow-hidden rounded-xl border border-hairline bg-panel">
      <div className="shrink-0 border-b border-hairline px-3 py-2">
        <div className="font-mono text-[12px] leading-4 text-ink-secondary">
          <ExpandableText text={company.workspaceRoot} mono />
        </div>
        {gitLine !== null && (
          <p className="mt-1 flex items-center gap-1.5 text-[12px] leading-4 text-ink-secondary">
            <GitBranch size={14} aria-hidden="true" className="shrink-0" />
            <ExpandableText text={gitLine} className="min-w-0 flex-1" />
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {window.ogb?.openFolder && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void window.ogb?.openFolder?.(company.workspaceRoot!)}>
              <FolderOpen size={14} aria-hidden="true" />{t("workspace.openFolder")}
            </button>
          )}
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={!vscodeAvailable} onClick={() => void openInVsCode()}>
            <Code size={14} aria-hidden="true" />{t("workspace.openInVsCode")}
          </button>
          {!vscodeAvailable && <span className="text-[12px] leading-4 text-ink-tertiary">{t("workspace.vscodeDesktopOnly")}</span>}
          {window.ogb?.pickFolder && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={savingFolder} onClick={() => void changeFolder()}>
              {savingFolder ? t("company.folderSaving") : t("workspace.changeFolder")}
            </button>
          )}
        </div>
        {company.workspaceRoot && <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">{t("workspace.vscodeExtensionHint")}</p>}
        {vscodeAvailable && vscodeStatus && (
          <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">
            {vscodeStatus.found && vscodeStatus.path
              ? t("workspace.vscodeFound", { path: vscodeStatus.path })
              : t("workspace.vscodeNotFound")}
          </p>
        )}
        {vscodeStatus?.found && vscodeStatus.source === "known-location" && vscodeStatus.path && (
          <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">{t("workspace.vscodeNotOnPath", { path: vscodeStatus.path })}</p>
        )}
        {(folderError || vscodeError) && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{folderError || vscodeError}</p>}
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="max-h-44 shrink-0 overflow-y-auto border-b border-hairline px-3 py-2 lg:max-h-none lg:w-56 lg:border-b-0 lg:border-e">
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
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-2">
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

      <DepartmentsView companyId={company.id} />

      <section aria-label={t("workspace.proposals")}>
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.proposals")}</h3>
        {proposals.length === 0 ? (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.noProposals")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {proposals.map((summary) => (
              <ProposalRow key={summary.proposalId} company={company} summary={summary} onDecided={refreshAfterDecision} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("workspace.activity")}>
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.activity")}</h3>
        {activity.length === 0 ? (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.activityEmpty")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {activity.map((event) => (
              <li key={event.id} dir="auto" className="text-[13px] leading-[18px] text-ink-secondary">
                <span className="font-medium text-ink">{event.actor}</span> {t(ACTIVITY_KEY[event.action])}{" "}
                <span className="truncate font-mono text-[12px]">{event.detail}</span>{" "}
                <span className="text-ink-tertiary">· {relativeTime(event.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("workspace.tests")}>
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.tests")}</h3>
        <div className="mt-2 flex gap-2">
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={testRunning} onClick={() => void runTests()}>
            <Play size={14} aria-hidden="true" />{testRunning ? t("workspace.testRunning") : t("workspace.runTests")}
          </button>
        </div>
        {testError && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{testError}</p>}
        {testRun && testRun.command === null && (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.noTestCommand")}</p>
        )}
        {testRun?.result && (
          <div className="mt-2">
            <p className="text-[13px] leading-[18px] text-ink">
              <span dir="auto" className="font-mono text-[12px]">{testRun.command}</span>{" "}
              · {testRun.result.timedOut ? t("workspace.runTimedOut") : testRun.result.exitCode !== 0 ? t("workspace.testFailed") : t("workspace.testPassed")}
            </p>
            {(testRun.result.stdout || testRun.result.stderr) && (
              <pre dir="auto" className="mt-1 max-h-64 overflow-auto rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] leading-5 text-ink">
                {testRun.result.stdout}{testRun.result.stderr}
              </pre>
            )}
          </div>
        )}
      </section>

        </div>
      </div>
      <WorkspaceTerminalDock companyId={company.id} runs={runs} command={command} commandRunning={commandRunning} commandError={commandError}
        onCommandChange={setCommand} onRun={() => void runCommand()} />
      <LiveWorkerPanel />
      <WorkspaceStatusBar company={company} pendingApprovals={pendingApprovals} />
    </div>
  );
}
