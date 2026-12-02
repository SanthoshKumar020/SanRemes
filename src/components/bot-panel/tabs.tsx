import { useRef } from "react";

import { usePowerMode } from "@/lib/interface-mode";
import { t } from "@/lib/i18n";
import type { Bot } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { AccessSection } from "../bot-settings/AccessSection";
import { BotApiCard } from "../bot-settings/BotApiCard";
import { HistorySection } from "../bot-settings/HistorySection";
import { IdentitySection } from "../bot-settings/IdentitySection";
import { MemorySection } from "../bot-settings/MemorySection";
import { ModelSection } from "../bot-settings/ModelSection";
import { OverviewSection } from "../bot-settings/OverviewSection";
import { PackageProvenance } from "../bot-settings/PackageProvenance";
import { PermissionsSection } from "../bot-settings/PermissionsSection";
import { RoutinesSection } from "../bot-settings/RoutinesSection";
import { SkillsSection } from "../bot-settings/SkillsSection";
import { SlackSection } from "../bot-settings/SlackSection";
import { SoulSection } from "../bot-settings/SoulSection";
import { UsageSection } from "../bot-settings/UsageSection";
import { useBotHistory, useBotOverview, HistoryRollbackDialog } from "../bot-settings/useBotOverview";
import { useBotSettingsDerived } from "../bot-settings/useBotSettingsDerived";
import { useSlackManagementUrl } from "../bot-settings/useSlackManagement";
import { useChoosesVisibility, VisibilitySection } from "../bot-settings/VisibilitySection";
import { VoiceSection } from "../bot-settings/VoiceSection";
import { SystemsPanelCard } from "../SystemsPanelCard";
import { ComputerTab } from "./ComputerTab";
import { DetailsTab } from "./DetailsTab";
import { LibraryTab } from "./LibraryTab";
import { ApprovalCard } from "./ApprovalCard";
import { CallModeCard } from "./CallModeCard";
import { GovernanceCard } from "./GovernanceCard";
import { HeavyBotRow } from "./HeavyBotRow";
import { AppsPage, SkillsPage } from "./pages";
import type { SimplePageId } from "./page-registry";
import { TAB_INTRO, type PanelTab } from "./page-registry";
import { SoulChanges } from "./SoulChanges";

/** A tab's first line: what the tab is for, in plain words. */
export function TabIntro({ tab }: { tab: PanelTab }) {
  return (
    <p data-panel-tab-intro={tab} className="px-1 pb-1 pt-1 text-[13px] leading-[18px] text-ink-secondary">
      {t(TAB_INTRO[tab])}
    </p>
  );
}

type Derived = ReturnType<typeof useBotSettingsDerived>;

export interface TabProps {
  bot: Bot;
  derived: Derived;
  onOpen: (page: SimplePageId) => void;
}

/** The bot at a glance: what it does, who it is, and this conversation. */
export function ChatTab({ bot, derived, onOpen }: TabProps) {
  const dispatch = useStoreDispatch();
  // The tab edits the bot's name, title and blurb inline, so the overview reads once instead of on every keystroke.
  const { overview, overviewError, prompt, promptError } = useBotOverview(bot, { overview: true, prompt: true, followEdits: false });
  return (
    <div data-panel-tabpanel="chat" className="flex flex-col gap-4 pt-2">
      <TabIntro tab="chat" />
      <div data-panel-card="overview">
        {overview === null && overviewError ? (
          <div className="rounded-xl bg-card p-4 text-[13px] text-ink-secondary">{t("botSettings.overviewFailed")}</div>
        ) : (
          <OverviewSection
            overview={overview}
            refreshError={overview !== null && overviewError}
            prompt={prompt}
            promptError={promptError}
            onOpen={(target) => dispatch({ type: "toggleSettings", open: true, section: target })}
            onSetup={derived.canCoordinate && !bot.busy ? () => {
              dispatch({ type: "toggleSettings", open: false });
              dispatch({ type: "send", botId: bot.id, text: "/setup", threadId: bot.threadId });
            } : undefined}
          />
        )}
      </div>
      <IdentitySection bot={bot} patch={derived.patch} activeState={derived.activeState} mascotMotion={null} parts={["name", "title", "blurb"]} />
      <DetailsTab bot={bot} derived={derived} onOpen={onOpen} />
    </div>
  );
}

/** Standing instructions, the reply style, and the systems attached to this bot. */
export function InstructionsTab({ bot, derived }: Omit<TabProps, "onOpen">) {
  return (
    <div data-panel-tabpanel="instructions" className="flex flex-col gap-4 pt-2">
      <TabIntro tab="instructions" />
      <SoulSection bot={bot} patch={derived.patch} />
      <SoulChanges bot={bot} />
      <SystemsPanelCard bot={bot} />
    </div>
  );
}

/** The bot's default model, effort, checker and fallback chain. */
export function ModelTab({ bot }: Pick<TabProps, "bot">) {
  return (
    <div data-panel-tabpanel="model" data-panel-card="model" className="pt-2">
      <TabIntro tab="model" />
      <ModelSection bot={bot} />
    </div>
  );
}

/** Connected apps, MCP servers, tool selection and skills. */
export function ToolsTab({ bot, derived }: Omit<TabProps, "onOpen">) {
  const power = usePowerMode();
  if (power) {
    return (
      <div data-panel-tabpanel="tools" className="flex flex-col gap-4 pt-2">
        <TabIntro tab="tools" />
        <AccessSection bot={bot} derived={derived} parts={["apps", "mcp", "tools"]} />
        <SkillsSection bot={bot} />
      </div>
    );
  }
  return (
    <div data-panel-tabpanel="tools" className="flex flex-col gap-3 pt-2">
      <TabIntro tab="tools" />
      <AppsPage bot={bot} derived={derived} />
      <SkillsPage bot={bot} derived={derived} />
    </div>
  );
}

/** Where it works, its screen, and its browser. */
export function ComputerTabPanel({ bot, derived, onOpen }: TabProps) {
  return (
    <div data-panel-tabpanel="computer">
      <TabIntro tab="computer" />
      <ComputerTab bot={bot} derived={derived} onOpen={onOpen} />
    </div>
  );
}

/** Voice, live calls and notifications. */
export function VoiceTab({ bot, derived }: Omit<TabProps, "onOpen">) {
  return (
    <div data-panel-tabpanel="voice" className="flex flex-col gap-4 pt-2">
      <TabIntro tab="voice" />
      <VoiceSection bot={bot} derived={derived} />
      <CallModeCard />
    </div>
  );
}

/** What it remembers, what it made, and its memory upkeep. */
export function MemoryTab({ bot, derived, onOpen }: TabProps) {
  const power = usePowerMode();
  return (
    <div data-panel-tabpanel="memory" className="flex flex-col gap-4 pt-2">
      <TabIntro tab="memory" />
      {power && <MemorySection bot={bot} active onToggle={(enabled) => derived.patch({ memoryEnabled: enabled })} />}
      <LibraryTab bot={bot} onOpen={onOpen} />
    </div>
  );
}

/** Approvals, routines, visibility, history, usage and the Bot API: the settings that used to live in the Advanced dialog. */
export function AdvancedTab({ bot, derived }: Omit<TabProps, "onOpen">) {
  const power = usePowerMode();
  const slackUrl = useSlackManagementUrl(bot.id);
  const choosesVisibility = useChoosesVisibility();
  const routineRuns = useStoreSelector((state) => state.routineRuns);
  const history = useBotHistory(bot, power);
  const tabRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={tabRef} data-panel-tabpanel="power" className="flex flex-col gap-4 pt-2">
      <TabIntro tab="advanced" />
      {power ? (
        <>
          <div data-panel-card="approval">
            <PermissionsSection bot={bot} derived={derived} />
          </div>
          <AccessSection bot={bot} derived={derived} parts={["webhooks", "always", "xResearch", "teamFiles"]} />
        </>
      ) : (
        <div data-panel-card="approval">
          <ApprovalCard bot={bot} derived={derived} />
        </div>
      )}
      <div data-panel-card="governance">
        <GovernanceCard bot={bot} />
      </div>
      <div data-panel-card="routines">
        <RoutinesSection bot={bot} routines={derived.botRoutines} runs={routineRuns} />
      </div>
      {slackUrl && (
        <div data-panel-card="slack">
          <SlackSection managementUrl={slackUrl} />
        </div>
      )}
      {power && (
        <div data-panel-card="history">
          {history.rows === null && history.error ? (
            <div className="rounded-xl bg-card p-4 text-[13px] text-ink-secondary">{t("botSettings.historyFailed")}</div>
          ) : (
            <HistorySection
              bot={bot}
              rows={history.rows}
              refreshError={history.rows !== null && history.error}
              onRollback={history.requestRollback}
              rollingBack={history.rollingBack || !history.revision}
            />
          )}
        </div>
      )}
      {power && (
        <div data-panel-card="usage">
          <UsageSection bot={bot} />
        </div>
      )}
      {choosesVisibility && (
        <div data-panel-card="visibility">
          <VisibilitySection bot={bot} />
        </div>
      )}
      {!power && <BotApiCard bot={bot} webhooksLink />}
      <HeavyBotRow bot={bot} />
      <PackageProvenance bot={bot} />
      {power && <HistoryRollbackDialog history={history} returnFocusRef={tabRef} />}
    </div>
  );
}
