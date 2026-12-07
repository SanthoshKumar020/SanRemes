import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Square, Terminal } from "lucide-react";
import type { WorkspaceCommandResult, WorkspaceTerminalChunk, WorkspaceTerminalSession } from "../../../shared/workspace";
import { pollTerminalOutput, sendTerminalInput, startTerminalSession, stopTerminalSession } from "@/lib/company-client";
import { t } from "@/lib/i18n";
import { ExpandableText } from "./ExpandableText";

const POLL_MS = 500;

/** The terminal, docked at the bottom of the workspace. Two modes share one
 * input: with no session, Run executes one command and lists the result
 * below; with a live session, the same input types into a persistent shell
 * — `cd` sticks, output streams into the transcript, and Interrupt sends
 * Ctrl-C. The runs list and the transcript each scroll on their own, so the
 * dock never grows the page. */
export function WorkspaceTerminalDock({ companyId, runs, command, commandRunning, commandError, onCommandChange, onRun }: {
  companyId: string;
  runs: WorkspaceCommandResult[];
  command: string;
  commandRunning: boolean;
  commandError: string;
  onCommandChange: (next: string) => void;
  onRun: () => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const transcriptRef = useRef<HTMLPreElement>(null);
  const [session, setSession] = useState<WorkspaceTerminalSession | null>(null);
  const [transcript, setTranscript] = useState<WorkspaceTerminalChunk[]>([]);
  const [sessionError, setSessionError] = useState("");
  const [sessionStarting, setSessionStarting] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const nextSeqRef = useRef(0);
  const sessionRunning = session?.running === true;

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [runs]);
  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight });
  }, [transcript]);
  useEffect(() => {
    if (!sessionRunning || !session) return;
    const timer = window.setInterval(() => {
      void pollTerminalOutput(companyId, session.sessionId, nextSeqRef.current).then((out) => {
        if (out.chunks.length > 0) {
          nextSeqRef.current = out.nextSeq;
          setTranscript((prev) => [...prev, ...out.chunks]);
        }
        if (!out.running) setSession((prev) => (prev ? { ...prev, running: false, exitCode: out.exitCode } : prev));
      }).catch(() => {});
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [companyId, session, sessionRunning]);

  const startSession = async () => {
    setSessionStarting(true);
    setSessionError("");
    try {
      const started = await startTerminalSession(companyId);
      nextSeqRef.current = 0;
      setTranscript([]);
      setSession(started);
    } catch {
      setSessionError(t("workspace.terminalFailed"));
    } finally {
      setSessionStarting(false);
    }
  };
  const stopSession = async () => {
    if (!session) return;
    try {
      await stopTerminalSession(companyId, session.sessionId);
    } catch {
      // The shell is already gone; the dock still shows the transcript.
    }
    setSession((prev) => (prev ? { ...prev, running: false } : prev));
  };
  const interrupt = async () => {
    if (!sessionRunning || !session) return;
    try {
      await sendTerminalInput(companyId, session.sessionId, "\x03");
    } catch {
      // The shell ended first; the next poll shows that.
    }
  };

  const submit = () => {
    const text = command.trim();
    if (!text) return;
    setHistory((prev) => [...prev, text]);
    setHistoryIndex(null);
    if (sessionRunning && session) {
      setTranscript((prev) => [...prev, { seq: -1, text: `$ ${text}\n`, stream: "stdout" }]);
      onCommandChange("");
      void sendTerminalInput(companyId, session.sessionId, `${text}\n`).catch(() => {});
    } else {
      onRun();
    }
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      submit();
      return;
    }
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && history.length > 0) {
      event.preventDefault();
      const next = historyIndex === null
        ? (event.key === "ArrowUp" ? history.length - 1 : 0)
        : event.key === "ArrowUp"
          ? Math.max(0, historyIndex - 1)
          : Math.min(history.length - 1, historyIndex + 1);
      setHistoryIndex(next);
      onCommandChange(history[next] ?? "");
    }
  };

  return (
    <section aria-label={t("workspace.terminal")} data-testid="workspace-terminal-dock"
      className="flex min-h-56 shrink-0 flex-col border-t border-edge bg-panel">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 pt-2">
        <Terminal size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.terminal")}</h3>
        {session && (
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] leading-4 text-ink-tertiary" title={session.cwd}>
            {sessionRunning ? t("workspace.terminalRunning") : t("workspace.terminalEnded")} · {session.cwd}
          </span>
        )}
        <span className="ms-auto flex shrink-0 gap-2">
          {sessionRunning ? (
            <>
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void interrupt()}>
                <Square size={14} aria-hidden="true" />{t("workspace.terminalInterrupt")}
              </button>
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void stopSession()}>
                {t("workspace.terminalStop")}
              </button>
            </>
          ) : (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={sessionStarting} onClick={() => void startSession()}>
              <Terminal size={14} aria-hidden="true" />{sessionStarting ? t("workspace.terminalRunning") : t("workspace.terminalStart")}
            </button>
          )}
        </span>
      </div>
      <div className="mt-2 flex shrink-0 gap-2 px-3">
        <label htmlFor="workspace-command" className="sr-only">{t("workspace.runCommandLabel")}</label>
        <input id="workspace-command" dir="auto" value={command} disabled={commandRunning}
          placeholder={t("workspace.runCommandPlaceholder")}
          onChange={(event) => onCommandChange(event.target.value)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[13px] leading-[18px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
        <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={commandRunning || !command.trim()} onClick={submit}>
          <Terminal size={14} aria-hidden="true" />{sessionRunning ? t("workspace.terminalSend") : t("workspace.runCommand")}
        </button>
      </div>
      {commandError && <p role="alert" className="mt-2 shrink-0 px-3 text-[12px] leading-4 text-danger">{commandError}</p>}
      {sessionError && <p role="alert" className="mt-2 shrink-0 px-3 text-[12px] leading-4 text-danger">{sessionError}</p>}
      {session !== null && (
        <pre ref={transcriptRef} dir="auto" className="mt-2 max-h-64 shrink-0 overflow-y-auto whitespace-pre-wrap break-words px-3 font-mono text-[12px] leading-5 text-ink">
          {transcript.map((chunk) => chunk.text).join("") || " "}
        </pre>
      )}
      {runs.length === 0 && session === null ? (
        <p className="mt-2 px-3 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.terminalEmpty")}</p>
      ) : runs.length > 0 && (
        <ul ref={listRef} className="mt-2 flex max-h-48 flex-col gap-2 overflow-y-auto px-3 pb-2">
          {runs.map((run, index) => (
            <li key={`${run.command}-${index}`} className="rounded-lg border border-hairline bg-card px-3 py-2">
              <p dir="auto" className="flex items-start gap-1 font-mono text-[12px] leading-4 text-ink">
                <span aria-hidden="true" className="shrink-0">$</span>
                <ExpandableText text={run.command} mono className="min-w-0 flex-1" />
                <span className="shrink-0 font-sans text-ink-tertiary">· {run.timedOut ? t("workspace.runTimedOut") : t("workspace.runExit", { count: run.exitCode ?? 0 })}</span>
              </p>
              {(run.stdout || run.stderr) && (
                <pre dir="auto" className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-5 text-ink-secondary">{run.stdout}{run.stderr}</pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
