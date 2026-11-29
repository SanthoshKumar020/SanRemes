import { useEffect, useMemo, useState } from "react";
import { Play, Repeat, Trash2 } from "lucide-react";

import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { relativeTime } from "@/lib/memory";
import { randomUuid } from "@/lib/random-uuid";
import { useShowThreads } from "@/lib/thread-preferences";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { api, openBot, useStore, type Bot } from "@/state/store";
import { SettingsGroup } from "./SettingsPrimitives";

export interface SavedWorkflowStep {
  tool: string;
  label: string;
}

export interface SavedWorkflow {
  id: string;
  request: string;
  createdAt: number;
  lastUsedAt: number;
  steps: SavedWorkflowStep[];
}

const STEP_VERBS: Record<string, LocaleKey> = {
  click: "clarity.workflows.step.click",
  double_click: "clarity.workflows.step.double_click",
  right_click: "clarity.workflows.step.right_click",
  set_value: "clarity.workflows.step.set_value",
  press_key: "clarity.workflows.step.press_key",
  scroll: "clarity.workflows.step.scroll",
  launch_app: "clarity.workflows.step.launch_app",
  bring_to_front: "clarity.workflows.step.bring_to_front",
  hotkey: "clarity.workflows.step.hotkey",
};

type LoadState = { status: "loading" | "ready" | "error"; workflows: SavedWorkflow[] };

function WorkflowCard({ bot, workflow, onForget }: { bot: Bot; workflow: SavedWorkflow; onForget: () => void }) {
  const { dispatch } = useStore();
  const showThreads = useShowThreads();
  const canForget = useOwnerOrAdmin() === true;
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState(false);
  const [forgetError, setForgetError] = useState(false);

  const run = () => {
    if (running) return;
    setRunning(true);
    setRunError(false);
    try {
      dispatch({ type: "toggleAppSettings", open: false });
      openBot(dispatch, bot, showThreads);
      dispatch({ type: "send", botId: bot.id, text: workflow.request, sendId: randomUuid(), threadId: bot.threadId });
    } catch {
      setRunError(true);
      setRunning(false);
    }
  };

  const forget = () => {
    setForgetError(false);
    api(`/api/bots/${bot.id}/saved-steps/${workflow.id}`, { method: "DELETE" })
      .then(() => onForget())
      .catch(() => setForgetError(true));
  };

  return (
    <div className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-ink">{workflow.request}</div>
          <div className="mt-0.5 text-[12px] text-ink-secondary">
            {t(workflow.steps.length === 1 ? "clarity.workflows.steps.one" : "clarity.workflows.steps.many", { count: workflow.steps.length })}
            {` · ${t("clarity.workflows.lastRun", { time: relativeTime(workflow.lastUsedAt) })}`}
          </div>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="ui-button ui-button-sm ui-button-primary shrink-0"
        >
          <Play size={12} aria-hidden="true" />
          {t(running ? "clarity.workflows.running" : "clarity.workflows.run")}
        </button>
      </div>
      <ol className="mt-2 flex flex-col gap-1">
        {workflow.steps.map((step, index) => (
          <li key={`${workflow.id}:${index}`} className="flex min-w-0 items-baseline gap-2 text-[13px] leading-[18px]">
            <span aria-hidden="true" className="w-4 shrink-0 text-right text-[12px] tabular-nums text-ink-tertiary">{index + 1}</span>
            <span className="shrink-0 font-medium text-ink">{t(STEP_VERBS[step.tool] ?? "clarity.workflows.step.unknown")}</span>
            <span className="min-w-0 truncate text-ink-secondary">{step.label}</span>
          </li>
        ))}
      </ol>
      {canForget && (
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={forget}
            className="flex items-center gap-1 rounded px-1 py-0.5 text-[12px] text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
          >
            <Trash2 size={12} aria-hidden="true" />
            {t("clarity.workflows.forget")}
          </button>
          {forgetError && <span role="alert" className="text-[12px] text-danger">{t("clarity.workflows.forgetFailed")}</span>}
        </div>
      )}
      {runError && <div role="alert" className="mt-2 text-[12px] text-danger">{t("clarity.workflows.runFailed")}</div>}
    </div>
  );
}

export function WorkflowsSection() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const bots = useMemo(() => state.bots.filter((bot) => !bot.hidden), [state.bots]);
  const [loads, setLoads] = useState<Record<string, LoadState>>({});
  const [retryNonce, setRetryNonce] = useState(0);
  const botKey = bots.map((bot) => bot.id).join(",");

  useEffect(() => {
    let alive = true;
    setLoads((current) => Object.fromEntries(bots.map((bot) => [bot.id, current[bot.id] ?? { status: "loading" as const, workflows: [] }])));
    for (const bot of bots) {
      api(`/api/bots/${bot.id}/saved-steps`)
        .then((result: { workflows?: SavedWorkflow[] }) => {
          if (!alive) return;
          setLoads((current) => ({ ...current, [bot.id]: { status: "ready", workflows: result.workflows ?? [] } }));
        })
        .catch(() => {
          if (!alive) return;
          setLoads((current) => ({ ...current, [bot.id]: { status: "error", workflows: current[bot.id]?.workflows ?? [] } }));
        });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botKey, retryNonce]);

  const loading = bots.some((bot) => (loads[bot.id]?.status ?? "loading") === "loading");
  const failed = bots.some((bot) => loads[bot.id]?.status === "error");
  const workflows = bots.flatMap((bot) => (loads[bot.id]?.workflows ?? []).map((workflow) => ({ bot, workflow })));
  const firstBot = bots[0] ?? null;

  const openBotChat = () => {
    if (!firstBot) return;
    dispatch({ type: "toggleAppSettings", open: false });
    openBot(dispatch, firstBot, showThreads);
  };

  const forgetWorkflow = (botId: string, workflowId: string) =>
    setLoads((current) => {
      const load = current[botId];
      if (!load) return current;
      return { ...current, [botId]: { ...load, workflows: load.workflows.filter((workflow) => workflow.id !== workflowId) } };
    });

  return (
    <SettingsGroup label={t("clarity.workflows.title")} description={t("clarity.workflows.line")} block="workflows">
      {loading && <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.workflows.checking")}</p>}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] text-danger">{t("clarity.workflows.loadFailed")}</span>
          <button type="button" onClick={() => setRetryNonce((n) => n + 1)} className="ui-button ui-button-sm">{t("commandAllowlist.retry")}</button>
        </div>
      )}
      {!loading && workflows.length === 0 && !failed && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.workflows.empty")}</p>
          {firstBot && (
            <button type="button" onClick={openBotChat} className="ui-button ui-button-sm">
              <Repeat size={14} aria-hidden="true" />
              {t("clarity.workflows.openBot", { name: firstBot.name })}
            </button>
          )}
        </div>
      )}
      {bots.map((bot) => {
        const botWorkflows = (loads[bot.id]?.workflows ?? []).map((workflow) => ({ workflow }));
        if (botWorkflows.length === 0) return null;
        return (
          <div key={bot.id} className="mt-3">
            <div className="mb-2 text-[12px] font-medium text-ink-tertiary">{bot.name}</div>
            <div className="flex flex-col gap-2">
              {botWorkflows.map(({ workflow }) => (
                <WorkflowCard key={workflow.id} bot={bot} workflow={workflow} onForget={() => forgetWorkflow(bot.id, workflow.id)} />
              ))}
            </div>
          </div>
        );
      })}
    </SettingsGroup>
  );
}
