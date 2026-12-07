import { use, useEffect, useState } from "react";
import { ChevronRight, Check } from "lucide-react";
import type { Message } from "@/state/store";
import { describeRun, workedLabel } from "@/lib/activity-runs";
import { t } from "@/lib/i18n";
import { usePowerMode } from "@/lib/interface-mode";
import { toolStepLabel } from "@/lib/tool-step-label";
import { isLiveTurnRun, turnChecklist, turnSteps } from "@/lib/turn-checklist";
import { ChatBusyContext } from "./MessageActions";
import { PeerMessagesContext } from "./PeerExchange";
import { TurnChecklist } from "./TurnChecklist";

export function ActivityRun({
  messages,
  forceOpen = false,
  children,
}: {
  messages: Message[];
  forceOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(forceOpen);
  const power = usePowerMode();
  const busy = use(ChatBusyContext);
  const transcript = use(PeerMessagesContext);
  const summary = power ? describeRun(messages) : describeRun(messages, toolStepLabel);
  const elapsed = (messages[messages.length - 1]?.at ?? 0) - (messages[0]?.at ?? 0);
  const finishedSummary = elapsed > 0 ? `${summary} · ${workedLabel(elapsed)}` : summary;
  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen]);
  // While the turn runs, the run reads as a live checklist instead of a finished summary.
  if (isLiveTurnRun(messages, transcript, busy)) {
    return <TurnChecklist data={turnChecklist(turnSteps(transcript, messages[messages.length - 1]?.turnId))}>{children}</TurnChecklist>;
  }
  if (open) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex min-w-0 justify-start">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-expanded
            className="flex min-w-0 max-w-full items-center gap-2 rounded-full border border-hairline/40 bg-panel px-3 py-1.5 text-[13px] text-ink-secondary hover:bg-control"
          >
            <ChevronRight size={13} className="shrink-0 rotate-90" />
            <span className="min-w-0 truncate font-medium leading-5">{summary}</span>
          </button>
        </div>
        {children}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 justify-start">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        title={t("chat.run.showSteps")}
        className="flex min-w-0 max-w-full items-center gap-2 rounded-full border border-hairline/40 bg-panel px-3 py-1.5 text-[13px] text-ink-secondary hover:bg-control"
      >
        <Check size={13} className="shrink-0 text-success" />
        <span className="min-w-0 max-w-[480px] truncate font-medium leading-5">{finishedSummary}</span>
        <ChevronRight size={13} className="shrink-0" />
      </button>
    </div>
  );
}
