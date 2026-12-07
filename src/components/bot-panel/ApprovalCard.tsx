import { ShieldCheck } from "lucide-react";

import { simpleApprovalName } from "@/lib/approval-mode-options";
import { alwaysAllowLabel } from "@/lib/always-allow-label";
import { t } from "@/lib/i18n";
import { currentTaskBot, type Bot } from "@/state/store";
import type { ApprovalMode } from "../../../shared/approval-mode";
import { ApprovalChip } from "../ComposerPlusMenu";
import type { useBotSettingsDerived } from "../bot-settings/useBotSettingsDerived";
import { useThreadApproval } from "../thread-approval";
import { Card, ColRow, RowIcon, RowText, Segmented, TrashButton, type SegmentOption } from "./rows";
import { useStoreDispatch } from "@/state/store-select";

type Derived = ReturnType<typeof useBotSettingsDerived>;

/** Before it acts: the bot's approval level, the conversation's own, and what it may do without asking. */
export function ApprovalCard({ bot, derived }: { bot: Bot; derived: Derived }) {
  const dispatch = useStoreDispatch();
  const approval = useThreadApproval(currentTaskBot(bot));
  const { patch, approvalMode, engine } = derived;
  const alwaysAllow = bot.alwaysAllow ?? [];

  // Antigravity's old Auto still executes as Ask: show that without changing the saved mode or granting Full.
  const displayedMode: ApprovalMode = engine?.driverKind === "antigravityAgent" && approvalMode === "auto" ? "ask" : approvalMode;
  const actsLabel = (mode: ApprovalMode) => simpleApprovalName(mode, engine?.driverKind);
  const actsOptions: SegmentOption<ApprovalMode>[] = [
    { value: "ask", label: actsLabel("ask"), tooltip: t("botSettings.simple.askHint") },
    { value: "full", label: actsLabel("full"), tooltip: t("botSettings.simple.fullHint") },
    ...(displayedMode === "ask" || displayedMode === "full"
      ? []
      : [{ value: displayedMode, label: actsLabel(displayedMode), disabled: true, tooltip: displayedMode === "custom" ? t("botPanel.acts.customHint") : undefined }]),
  ];
  const chooseActs = (mode: ApprovalMode) => {
    if (mode === approvalMode || (mode !== "ask" && mode !== "full")) return;
    dispatch({ type: "updateBot", botId: bot.id, patch: { approvalMode: mode, applyToAllThreads: true } });
  };

  return (
    <Card anchor="approval">
      <ColRow data-panel-row="approval">
        <div className="flex items-center gap-2.5">
          <RowIcon icon={ShieldCheck} />
          <RowText title={t("botSettings.simple.beforeActs", { name: bot.name })} hint={bot.busy ? t("approvalMode.whileWorking") : undefined} />
        </div>
        <div className="pl-[38px]">
          <Segmented
            attr="data-approval-choice"
            label={t("botSettings.simple.beforeActs", { name: bot.name })}
            value={displayedMode}
            onChange={chooseActs}
            options={actsOptions}
          />
        </div>
        {approval.choice && (
          <div data-panel-row="thread-approval" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-[38px]">
            <span className="text-[13px] text-ink-secondary">{t("botPanel.thisConversation")}</span>
            <span className="ms-auto flex">
              <ApprovalChip choice={approval.choice} />
            </span>
          </div>
        )}
        {alwaysAllow.length > 0 && (
          <div data-panel-row="always-allow" className="flex min-w-0 flex-col gap-1 pl-[38px]">
            <span className="text-[13px] text-ink-secondary">{t("botAccess.always.title")}</span>
            {alwaysAllow.map((entry) => (
              <div key={entry} className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink">{alwaysAllowLabel(entry)}</span>
                <TrashButton
                  data-panel-action={`always-allow:${entry}`}
                  label={t("botAccess.always.remove", { entry: alwaysAllowLabel(entry) })}
                  onClick={() => patch({ alwaysAllow: alwaysAllow.filter((key) => key !== entry) })}
                />
              </div>
            ))}
          </div>
        )}
      </ColRow>
    </Card>
  );
}
