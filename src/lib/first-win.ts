import { failedTurnCause } from "../../shared/failed-turn";
import { outcomeTemplate } from "./outcome-templates";
import type { FirstWin, OnboardingStatus } from "./onboarding";
import type { Bot as StoreBot, Message } from "@/state/store";

/** What the first job is honestly in: a reply that only asks for the file is not a result. */
export type FirstWinStatus = "needs-input" | "running" | "failed" | "ready";

export interface FirstWinState {
  started: boolean;
  /** Kept for the card: true only when the job has a result to open. */
  done: boolean;
  status: FirstWinStatus;
  detail: string;
  botId: string | null;
  templateId: string | null;
  resultMessageId: string | null;
}

const NOT_STARTED: FirstWinState = {
  started: false, done: false, status: "running", detail: "", botId: null, templateId: null, resultMessageId: null,
};

const ASKS_FOR_FILE = /\battach\b/i;

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.split("|").length > 2;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.includes("-") && /^[\s|:|-]+$/.test(trimmed);
}

export function messageHasTable(text: string): boolean {
  const lines = text.split("\n");
  return lines.some((line, index) => isTableRow(line) && isTableSeparator(lines[index + 1] ?? ""));
}

/** A reply counts as a result when it carries something to open: a data result, a file, a table — or, for a job
 * with no table to show for itself, the bot's own word that it finished: [done]. A plain reply, even a finished
 * one, is never a result: it may be a question, and the card must not call it done. */
export function messageJobState(text: string): "done" | "needs-input" | null {
  if (/\[done\]/i.test(text)) return "done";
  if (/\[needs-input\]/i.test(text)) return "needs-input";
  return null;
}

function messageHasResult(message: Message, csvJob: boolean): boolean {
  if (message.dataResult) return true;
  if ((message.attachments?.length ?? 0) > 0) return true;
  if (messageHasTable(message.text ?? "")) return true;
  return !csvJob && messageJobState(message.text ?? "") === "done";
}

function firstLine(text: string): string {
  return (text.split("\n")[0] ?? "").replace(/\[(?:done|needs-input)\]/gi, "").trim();
}

export function firstWinState(bots: readonly StoreBot[], record: OnboardingStatus | undefined): FirstWinState {
  const win: FirstWin | undefined = record?.firstWin;
  if (!win) return NOT_STARTED;
  const bot = bots.find((candidate) => !candidate.hidden && candidate.threadId === win.threadId);
  if (!bot) {
    return { started: true, done: false, status: "running", detail: "", botId: null, templateId: win.templateId, resultMessageId: null };
  }
  const csvJob = win.templateId === "clean-csv";
  const job = bot.messages.filter((message) => (message.at ?? 0) >= win.startedAt);
  const replies = job.filter(
    (message) => message.role === "bot" && message.kind === "text" && (message.turnCompletedAt ?? 0) >= win.startedAt && (message.text ?? "").trim(),
  );
  const result = [...replies].reverse().find((message) => messageHasResult(message, csvJob));
  if (result) {
    return {
      started: true, done: true, status: "ready", detail: firstLine(result.text ?? ""),
      botId: bot.id, templateId: win.templateId, resultMessageId: result.id,
    };
  }
  const lastReply = replies[replies.length - 1];
  const failedAt = Math.max(0, ...job
    .filter((message) => message.kind === "activity" && message.tool && failedTurnCause(message.tool.name) !== null)
    .map((message) => message.at ?? 0));
  if (failedAt > 0 && failedAt >= (lastReply?.at ?? 0)) {
    return {
      started: true, done: false, status: "failed", detail: lastReply ? firstLine(lastReply.text ?? "") : "",
      botId: bot.id, templateId: win.templateId, resultMessageId: null,
    };
  }
  if (win.sampleExpected && !win.sampleAttached) {
    return {
      started: true, done: false, status: "needs-input", detail: "",
      botId: bot.id, templateId: win.templateId, resultMessageId: null,
    };
  }
  if (lastReply && ASKS_FOR_FILE.test(lastReply.text ?? "")) {
    return {
      started: true, done: false, status: "needs-input", detail: firstLine(lastReply.text ?? ""),
      botId: bot.id, templateId: win.templateId, resultMessageId: null,
    };
  }
  if (!lastReply || bot.busy) {
    return {
      started: true, done: false, status: "running", detail: lastReply ? firstLine(lastReply.text ?? "") : "",
      botId: bot.id, templateId: win.templateId, resultMessageId: null,
    };
  }
  return {
    started: true, done: false, status: "needs-input", detail: firstLine(lastReply.text ?? ""),
    botId: bot.id, templateId: win.templateId, resultMessageId: null,
  };
}

export function firstWinTemplate(record: OnboardingStatus | undefined) {
  return record?.firstWin ? outcomeTemplate(record.firstWin.templateId) : undefined;
}
