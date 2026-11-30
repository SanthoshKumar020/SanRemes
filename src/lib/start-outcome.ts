import { createElement, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { stoppedAtBotLimit } from "@/lib/bot-limit";
import { composeMessage, fileAttachmentFromFile, type FileAttachment } from "@/lib/composer-attachments";
import { t } from "@/lib/i18n";
import type { OutcomeTemplate } from "@/lib/outcome-templates";
import type { Recommendation } from "@/lib/recommend";
import { attachThread } from "@/lib/systems";
import { useShowThreads } from "@/lib/thread-preferences";
import { openBot, useStore, type Bot as StoreBot } from "@/state/store";
import { NewBotDialog } from "@/components/lazy-screens";
import type { LocaleKey } from "@/locales";

/** A job that started: the chat it runs in, and the template it came from. */
export interface StartedOutcome {
  bot: StoreBot;
  threadId: string;
  template: OutcomeTemplate;
  /** The job expected the bundled sample: true when it was attached, false when it could not load. */
  sampleExpected: boolean;
  sampleAttached: boolean;
}

interface PendingFirstTask {
  template: OutcomeTemplate;
  useSample: boolean;
  /** Files the person attached for the job, uploaded through the composer's normal path. */
  attachments?: FileAttachment[];
  /** A folder the person picked for the job: its name, and the files inside it. In a browser the files
   * themselves travel as attachments; `path` is set only when the desktop picker returned one, so the
   * bot on that machine can open the folder instead. */
  folder?: { name: string; path?: string; files: string[] };
  /** Required inputs the person skipped: named in the opening message so the bot knows what is missing. */
  missingInputs?: string[];
}

export interface StartTemplateOptions {
  sample?: boolean;
  attachments?: FileAttachment[];
  folder?: { name: string; path?: string; files: string[] };
  missingInputs?: string[];
}

export function templateBlocked(
  template: OutcomeTemplate,
  config: { postiz?: { configured?: boolean } } | null | undefined,
): LocaleKey | null {
  if (template.requires === "postiz" && config?.postiz?.configured !== true) return "onboarding.first.needsPostiz";
  return null;
}

/** A missing file comes back as the app page, so only a reply that is really the CSV counts — and only one
 * that starts with this template's own expected header. */
export async function fetchSampleFile(template: OutcomeTemplate): Promise<FileAttachment | null> {
  const sample = template.sampleFile;
  if (!sample) return null;
  try {
    if (typeof fetch !== "function") return null;
    const response = await fetch(sample.url);
    if (!response.ok) return null;
    if (!(response.headers.get("content-type") ?? "").includes("csv")) return null;
    const text = await response.text();
    if (template.sampleHeader && !text.startsWith(template.sampleHeader)) return null;
    return await fileAttachmentFromFile(new File([text], sample.name, { type: "text/csv" }));
  } catch {
    return null;
  }
}

/** The folder's file names as one line for the opening message: the first twelve, then how many more. */
function folderFileList(files: string[]): string {
  const shown = files.slice(0, 12);
  return files.length > shown.length
    ? `${shown.join(", ")} and ${files.length - shown.length} more`
    : shown.join(", ");
}

export interface StartOutcome {
  startTemplate: (template: OutcomeTemplate, options?: StartTemplateOptions) => void;
  startRecommendation: (recommendation: Recommendation) => void;
  systemBusyId: string | null;
  useError: string;
  dialog: ReactNode;
}

export function useStartOutcome(options?: {
  freshBot?: boolean;
  onStarted?: (started: StartedOutcome) => void;
}): StartOutcome {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [addingBotId, setAddingBotId] = useState<string | null>(null);
  const [pendingFirstTask, setPendingFirstTask] = useState<PendingFirstTask | null>(null);
  const [systemBusyId, setSystemBusyId] = useState<string | null>(null);
  const [useError, setUseError] = useState("");
  const samples = useRef(new Map<string, Promise<FileAttachment | null>>());
  const bots = state.bots.filter((bot) => !bot.hidden);
  const selected = bots.find((bot) => bot.id === state.selectedId) ?? bots[0] ?? null;

  const prepareSample = (template: OutcomeTemplate): Promise<FileAttachment | null> => {
    if (!template.sampleFile) return Promise.resolve(null);
    const cached = samples.current.get(template.id);
    if (cached) return cached;
    // A failed download must not stick: only a sample that really loaded is cached, so retrying the same card
    // downloads it again instead of replaying the failure.
    const ready = fetchSampleFile(template).then((attachment) => {
      if (!attachment) samples.current.delete(template.id);
      return attachment;
    });
    samples.current.set(template.id, ready);
    return ready;
  };

  const sendFirst = async (bot: StoreBot, template: OutcomeTemplate, first: PendingFirstTask) => {
    const expectsSample = first.useSample && Boolean(template.sampleFile);
    let text: string | null = template.firstTask;
    let attached = false;
    const attachments = [...(first.attachments ?? [])];
    if (expectsSample) {
      const attachment = await prepareSample(template).catch(() => null);
      if (attachment) {
        attachments.push(attachment);
        attached = true;
      } else {
        // The bundled sample could not load: send nothing, so the job does not start on a prompt that pretends
        // the file is there. Home shows it as needing the file instead.
        text = null;
      }
    } else if (!first.useSample && template.firstTaskWithoutSample) {
      text = template.firstTaskWithoutSample;
    }
    if (text !== null) {
      const folderLines = first.folder
        ? [
          first.folder.path
            ? t("outcomes.folderContextPath", { name: first.folder.name, path: first.folder.path })
            : t("outcomes.folderContext", { name: first.folder.name }),
          ...(first.folder.files.length ? [t("outcomes.folderFiles", { files: folderFileList(first.folder.files) })] : []),
        ]
        : [];
      const notes = [
        ...folderLines,
        ...(first.missingInputs?.length ? [t("outcomes.missingInputs", { inputs: first.missingInputs.join(", ") })] : []),
      ];
      // A job with no table to show for itself reports its state in the reply: [done] when it finished,
      // [needs-input] when it needs the person. The CSV job's tidy table is its result, so it needs no marker.
      const stateNote = template.id === "clean-csv"
        ? null
        : "When you reply, end with [done] if the job is finished, or [needs-input] if you need something from me first.";
      const body = notes.length ? `${text}\n\n${notes.join("\n\n")}` : text;
      dispatch({ type: "send", botId: bot.id, text: composeMessage(stateNote ? `${body}\n\n${stateNote}` : body, attachments), threadId: bot.threadId });
    }
    openBot(dispatch, bot, showThreads);
    options?.onStarted?.({ bot, threadId: bot.threadId, template, sampleExpected: expectsSample, sampleAttached: attached });
  };

  const startSystemOn = async (bot: StoreBot, systemId: string, template: OutcomeTemplate | null, first: PendingFirstTask | null) => {
    setSystemBusyId(systemId);
    setUseError("");
    try {
      await attachThread(bot.threadId, systemId);
      if (template && first) await sendFirst(bot, template, first);
      else openBot(dispatch, bot, showThreads);
    } catch {
      setUseError(t("clarity.systems.useFailed"));
    } finally {
      setSystemBusyId(null);
    }
  };

  const startSystem = (systemId: string, template: OutcomeTemplate | null, first: PendingFirstTask | null) => {
    if (options?.freshBot || !selected) {
      dispatch({ type: "newBot", onCreated: (bot) => void startSystemOn(bot, systemId, template, first) });
      return;
    }
    void startSystemOn(selected, systemId, template, first);
  };

  const startBot = (botId: string, first: PendingFirstTask | null) => {
    if (stoppedAtBotLimit(state)) return;
    setPendingFirstTask(first);
    setAddingBotId(botId);
  };

  const startRecommendation = (recommendation: Recommendation) => {
    if (recommendation.kind === "bot") startBot(recommendation.id, null);
    else startSystem(recommendation.id, null, null);
  };

  const startTemplate = (template: OutcomeTemplate, startOptions?: StartTemplateOptions) => {
    const first: PendingFirstTask = {
      template,
      useSample: startOptions?.sample ?? true,
      attachments: startOptions?.attachments,
      folder: startOptions?.folder,
      missingInputs: startOptions?.missingInputs,
    };
    if (template.sampleFile && first.useSample) void prepareSample(template);
    if (template.kind === "bot") startBot(template.targetId, first);
    else startSystem(template.targetId, template, first);
  };

  const onBotCreated = (bot: StoreBot) => {
    const pending = pendingFirstTask;
    setPendingFirstTask(null);
    if (pending) void sendFirst(bot, pending.template, pending);
  };

  const closeDialog = () => {
    setAddingBotId(null);
    setPendingFirstTask(null);
  };

  return {
    startTemplate,
    startRecommendation,
    systemBusyId,
    useError,
    dialog: addingBotId
      ? createPortal(
        createElement(NewBotDialog, { readyBotId: addingBotId, onClose: closeDialog, onCreated: onBotCreated }),
        document.body,
      )
      : null,
  };
}
