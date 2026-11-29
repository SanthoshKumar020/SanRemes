import { outcomeTemplate } from "./outcome-templates";
import type { FirstWin, OnboardingStatus } from "./onboarding";
import type { Bot as StoreBot } from "@/state/store";

export interface FirstWinState {
  started: boolean;
  done: boolean;
  detail: string;
  botId: string | null;
  templateId: string | null;
}

const NOT_STARTED: FirstWinState = { started: false, done: false, detail: "", botId: null, templateId: null };

export function firstWinState(bots: readonly StoreBot[], record: OnboardingStatus | undefined): FirstWinState {
  const win: FirstWin | undefined = record?.firstWin;
  if (!win) return NOT_STARTED;
  const bot = bots.find((candidate) => !candidate.hidden && candidate.threadId === win.threadId);
  if (!bot) return { started: true, done: false, detail: "", botId: null, templateId: win.templateId };
  const done = bot.messages.filter(
    (message) => message.role === "bot" && message.kind === "text" && (message.turnCompletedAt ?? 0) >= win.startedAt && (message.text ?? "").trim(),
  );
  const last = done[done.length - 1];
  return {
    started: true,
    done: Boolean(last),
    detail: last ? ((last.text ?? "").split("\n")[0] ?? "") : "",
    botId: bot.id,
    templateId: win.templateId,
  };
}

export function firstWinTemplate(record: OnboardingStatus | undefined) {
  return record?.firstWin ? outcomeTemplate(record.firstWin.templateId) : undefined;
}
