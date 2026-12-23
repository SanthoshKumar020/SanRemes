import { useEffect, useRef } from "react";
import { Terminal } from "lucide-react";
import type { WorkspaceCommandResult } from "../../../shared/workspace";
import { t } from "@/lib/i18n";
import { ExpandableText } from "./ExpandableText";

/** The terminal, docked at the bottom of the workspace: the run control and
 * the runs, latest first, in a pane that scrolls on its own so the dock
 * never grows the page. A new run brings the list back to the top. */
export function WorkspaceTerminalDock({ runs, command, commandRunning, commandError, onCommandChange, onRun }: {
  runs: WorkspaceCommandResult[];
  command: string;
  commandRunning: boolean;
  commandError: string;
  onCommandChange: (next: string) => void;
  onRun: () => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [runs]);
  return (
    <section aria-label={t("workspace.terminal")} data-testid="workspace-terminal-dock"
      className="flex h-56 shrink-0 flex-col border-t border-edge bg-panel">
      <div className="flex shrink-0 items-center gap-1.5 px-3 pt-2">
        <Terminal size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("workspace.terminal")}</h3>
      </div>
      <div className="mt-2 flex shrink-0 gap-2 px-3">
        <label htmlFor="workspace-command" className="sr-only">{t("workspace.runCommandLabel")}</label>
        <input id="workspace-command" dir="auto" value={command} disabled={commandRunning}
          placeholder={t("workspace.runCommandPlaceholder")}
          onChange={(event) => onCommandChange(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") onRun(); }}
          className="min-w-0 flex-1 rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[13px] leading-[18px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
        <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={commandRunning || !command.trim()} onClick={onRun}>
          <Terminal size={14} aria-hidden="true" />{t("workspace.runCommand")}
        </button>
      </div>
      {commandError && <p role="alert" className="mt-2 shrink-0 px-3 text-[12px] leading-4 text-danger">{commandError}</p>}
      {runs.length === 0 ? (
        <p className="mt-2 px-3 text-[13px] leading-[18px] text-ink-secondary">{t("workspace.terminalEmpty")}</p>
      ) : (
        <ul ref={listRef} className="mt-2 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-2">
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
