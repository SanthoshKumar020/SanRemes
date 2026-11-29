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
}

export function templateBlocked(
  template: OutcomeTemplate,
  config: { postiz?: { configured?: boolean } } | null | undefined,
): LocaleKey | null {
  if (template.requires === "postiz" && config?.postiz?.configured !== true) return "onboarding.first.needsPostiz";
  return null;
}

/** A missing file comes back as the app page, so only a reply that is really the CSV counts. */
export async function fetchSampleFile(sample: { name: string; url: string }): Promise<FileAttachment | null> {
  try {
    if (typeof fetch !== "function") return null;
    const response = await fetch(sample.url);
    if (!response.ok) return null;
    if (!(response.headers.get("content-type") ?? "").includes("csv")) return null;
    const text = await response.text();
    if (!text.startsWith("order_id,")) return null;
    return await fileAttachmentFromFile(new File([text], sample.name, { type: "text/csv" }));
  } catch {
    return null;
  }
}

export interface StartOutcome {
  startTemplate: (template: OutcomeTemplate, options?: { sample?: boolean }) => void;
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
    const ready = fetchSampleFile(template.sampleFile);
    samples.current.set(template.id, ready);
    return ready;
  };

  const sendFirst = async (bot: StoreBot, template: OutcomeTemplate, useSample: boolean) => {
    const expectsSample = useSample && Boolean(template.sampleFile);
    let text: string | null = template.firstTask;
    let attached = false;
    if (expectsSample) {
      const attachment = await prepareSample(template).catch(() => null);
      if (attachment) {
        text = composeMessage(template.firstTask, [attachment]);
        attached = true;
      } else {
        // The bundled sample could not load: send nothing, so the job does not start on a prompt that pretends
        // the file is there. Home shows it as needing the file instead.
        text = null;
      }
    } else if (!useSample && template.firstTaskWithoutSample) {
      text = template.firstTaskWithoutSample;
    }
    if (text !== null) dispatch({ type: "send", botId: bot.id, text, threadId: bot.threadId });
    openBot(dispatch, bot, showThreads);
    options?.onStarted?.({ bot, threadId: bot.threadId, template, sampleExpected: expectsSample, sampleAttached: attached });
  };

  const startSystemOn = async (bot: StoreBot, systemId: string, template: OutcomeTemplate | null, useSample: boolean) => {
    setSystemBusyId(systemId);
    setUseError("");
    try {
      await attachThread(bot.threadId, systemId);
      if (template) await sendFirst(bot, template, useSample);
      else openBot(dispatch, bot, showThreads);
    } catch {
      setUseError(t("clarity.systems.useFailed"));
    } finally {
      setSystemBusyId(null);
    }
  };

  const startSystem = (systemId: string, template: OutcomeTemplate | null, useSample = true) => {
    if (options?.freshBot || !selected) {
      dispatch({ type: "newBot", onCreated: (bot) => void startSystemOn(bot, systemId, template, useSample) });
      return;
    }
    void startSystemOn(selected, systemId, template, useSample);
  };

  const startBot = (botId: string, template: OutcomeTemplate | null, useSample = true) => {
    if (stoppedAtBotLimit(state)) return;
    setPendingFirstTask(template ? { template, useSample } : null);
    setAddingBotId(botId);
  };

  const startRecommendation = (recommendation: Recommendation) => {
    if (recommendation.kind === "bot") startBot(recommendation.id, null);
    else startSystem(recommendation.id, null);
  };

  const startTemplate = (template: OutcomeTemplate, startOptions?: { sample?: boolean }) => {
    const useSample = startOptions?.sample ?? true;
    if (template.sampleFile && useSample) void prepareSample(template);
    if (template.kind === "bot") startBot(template.targetId, template, useSample);
    else startSystem(template.targetId, template, useSample);
  };

  const onBotCreated = (bot: StoreBot) => {
    const pending = pendingFirstTask;
    setPendingFirstTask(null);
    if (pending) void sendFirst(bot, pending.template, pending.useSample);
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
