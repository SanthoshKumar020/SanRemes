import { useState } from "react";

import { t } from "@/lib/i18n";
import { modelLabel } from "@/lib/model-label";
import { switchThreadModel } from "@/lib/model-switch";
import type { Bot } from "@/state/store";
import { sameFields, useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { sameModelSelection } from "../../shared/thread-model";
import { EffortRow } from "./ModelPicker";
import { Select } from "./Select";

export function BusyModelMenu({ bot, threadId, updateBotDefault, variants }: { bot: Bot; threadId?: string; updateBotDefault: boolean; variants: boolean }) {
  const { instances } = useStoreSelector((s) => ({ instances: s.instances }), sameFields);
  const dispatch = useStoreDispatch();
  const [switchError, setSwitchError] = useState<string | null>(null);
  const selection = bot.modelSelection;
  const instance = instances.find((candidate) => candidate.instanceId === selection.instanceId);
  const switchTo = async (model: string) => {
    if (!threadId || model === selection.model) return;
    setSwitchError(null);
    try {
      const result = await switchThreadModel(bot.id, threadId, { instanceId: selection.instanceId, model });
      dispatch({ type: "botPatched", bot: { ...bot,
        tasks: bot.tasks?.map((task) => task.threadId !== threadId ? task
          : { ...task, modelSelection: result.selection, followsBotModel: sameModelSelection(result.selection, bot.modelSelection) }) } });
    } catch (error) {
      setSwitchError(error instanceof Error ? error.message : String(error));
    }
  };
  return (
    <div data-model-busy className="flex flex-col py-1">
      {threadId && instance && (
        <label className="flex items-center justify-between gap-3 px-3.5 py-[5px]">
          <span className="text-[13px] leading-[18px] text-ink">{t("model.simple.model")}</span>
          <Select size="sm" variant="quiet" className="max-w-[65%]" aria-label={t("model.simple.model")} value={selection.model}
            onChange={(event) => void switchTo(event.target.value)}>
            {instance.models.options.map((option) => (
              <option key={option.id} value={option.id}>{modelLabel(instance, option.id)}</option>
            ))}
          </Select>
        </label>
      )}
      <EffortRow
        compact
        bot={bot}
        threadId={threadId}
        updateBotDefault={updateBotDefault}
        className="px-3.5 py-[5px]"
        label={<span className="text-[13px] leading-[18px] text-ink">{variants ? t("model.simple.reasoning") : t("model.section.effort")}</span>}
      />
      {threadId && (
        <p data-model-busy-scope className="px-3.5 py-1 text-[12px] leading-4 text-ink-tertiary">
          {t(updateBotDefault ? "model.scope.botHelp" : "model.scope.threadHelp")}
        </p>
      )}
      <p className="px-3.5 py-1 text-[12px] leading-4 text-ink-tertiary">{t("model.reasoningNextTurn")}</p>
      <p className="px-3.5 py-1 text-[12px] leading-4 text-ink-tertiary">{t(threadId ? "model.switchLive" : "model.busy")}</p>
      {switchError && <p role="alert" className="px-3.5 py-1 text-[12px] leading-4 text-danger">{switchError}</p>}
    </div>
  );
}
