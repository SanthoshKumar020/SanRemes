import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { productName } from "@/lib/brand";
import { skillsLibraryEnabled } from "@/lib/feature-flags";
import { useStoreSelector } from "@/state/store-select";
import { AdminOnly } from "../../AdminOnly";
import { AutomaticRecoverySettings } from "../../AutomaticRecoverySettings";
import { AwayEmailsSetting } from "../../AwayEmailsSetting";
import { PausedBotsButton } from "../../AwakeBotsPicker";
import { BrowserProxyRow, BuiltInBrowserRow, NewBrowserSettings, ServerSitesRow } from "../../BrowserSettingsRows";
import { CacheKeepWarmSettings } from "../../CacheKeepWarmSettings";
import { CloudKeepHere } from "../../CloudKeepHere";
import { DecisionModelSettings } from "../../DecisionModelSettings";
import { DisplayNameSetting } from "../../DisplayNameSetting";
import { EnginesSettings } from "../../EnginesSettings";
import { ImageGenerationSettings } from "../../ImageGenerationSettings";
import { LocalComputerSection } from "../../LocalComputerSection";
import { McpCallTimeoutSettings } from "../../McpCallTimeoutSettings";
import { DefaultBotSettings } from "../../NewBotDialog";
import { ProfileFields } from "../../ProfileSettings";
import { RemoteTeammatesSettings } from "../../RemoteTeammatesSettings";
import { RoomTurnTimeoutSettings } from "../../RoomTurnTimeoutSettings";
import { SavedStepsRow } from "../../SavedStepsRow";
import { WorkflowsSection } from "../../WorkflowsSection";
import { WatchSection } from "../../WatchSection";
import { ComputerSessionsSection } from "../../ComputerSessionsSection";
import { Card, SettingRow, SettingsDisclosureRow, SettingsFoldRow, SettingsGroup, SettingsRows } from "../../SettingsPrimitives";
import { KEY_SECTIONS } from "../../keys/key-catalog";
import { DesktopKinds } from "../DesktopKinds";
import { SkillsSection } from "../../SkillsSection";
import { ThreadConcurrencySettings } from "../../ThreadConcurrencySettings";
import { KeysPage } from "../../keys/KeysPage";
import { KEYS_ANCHOR_FOR_FOCUS } from "../../keys/key-focus";
import { AgentReachSettings } from "../../AgentReachSettings";
import { ConnectorHubSettings } from "../../ConnectorHubSettings";
import { BrowserProfilesRow, NewBotEffortRow } from "../../AppSettingsRows";
import { useSettingsShell } from "../settings-shell";
import { PowerPagePart, PowerSection } from "../PowerSection";

export function AiPage() {
  const { ctx, anchor } = useSettingsShell();
  const [more, setMore] = useState(false);
  // Simple ends after Providers: Other services is one closed fold row, so the page fits one window.
  const asksForKeys = anchor === "ai-keys" || anchor === KEYS_ANCHOR_FOR_FOCUS;
  const [services, setServices] = useState(ctx.power || asksForKeys);
  useEffect(() => { if (asksForKeys) setServices(true); }, [asksForKeys]);
  const shown = ctx.power || services;
  const count = KEY_SECTIONS.filter((section) => section.id !== "ai").length;
  return <>
    <AdminOnly>
      <div data-settings-block="providers" className="flex scroll-mt-4 flex-col gap-6">
        <EnginesSettings simple more={{ id: "ai-more", open: more, onToggle: () => setMore((open) => !open) }} />
      </div>
      {!ctx.power && (
        <SettingsGroup block="ai-keys-fold">
          <SettingsRows>
            <SettingsFoldRow id="ai-other-services" title={t("settings.ai.otherServices")} subtitle={t("settings.ai.otherServicesLine")} value={String(count)} open={shown} onToggle={() => setServices(!shown)} />
          </SettingsRows>
        </SettingsGroup>
      )}
      {shown && (
        <SettingsGroup label={ctx.power ? t("settings.ai.otherServices") : undefined} description={t("settings.ai.otherServicesLine")} block="ai-keys">
          <KeysPage bare exclude={anchor === "ai-keys" ? [] : ["ai"]} />
        </SettingsGroup>
      )}
      <PowerSection anchor="backup-model"><SettingsGroup label={t("settings.ai.backupModel")} block="backup-model"><AutomaticRecoverySettings /></SettingsGroup></PowerSection>
      <PowerSection anchor="agent-reach"><SettingsGroup label={t("settings.agentReach.title")} description={t("settings.agentReach.line")} block="agent-reach"><AgentReachSettings /></SettingsGroup></PowerSection>
      <PowerSection anchor="connector-hub"><SettingsGroup label={t("settings.connectorHub.title")} description={t("settings.connectorHub.line")} block="connector-hub"><ConnectorHubSettings /></SettingsGroup></PowerSection>
      <PowerSection anchor="routing"><DecisionModelSettings /></PowerSection>
      <PowerSection anchor="images"><ImageGenerationSettings /></PowerSection>
    </AdminOnly>
  </>;
}

/** `listed` is the Team Defaults section's own listing of the bots source, so an anchor-opened page part does not
 * leak the other Power-only parts into Simple. */
export function BotsPage({ listed }: { listed?: boolean }) {
  const { ctx } = useSettingsShell();
  const config = useStoreSelector((state) => state.config);
  const paused = (config?.pausedBots?.length ?? 0) > 0;
  return <>
    {paused && <PowerPagePart anchor="awake" listed={listed}><SettingsGroup block="awake"><SettingsRows><SettingRow title={t("settings.bots.awakeTitle")} subtitle={t("settings.bots.awakeLine")}><PausedBotsButton /></SettingRow></SettingsRows></SettingsGroup></PowerPagePart>}
    <PowerPagePart anchor="about-you" listed={listed}><SettingsGroup label={t("settings.bots.aboutYou")} block="about-you"
      footnote={ctx.here || !ctx.desktop ? t("settings.bots.aboutYouHome", { app: productName() }) : undefined}>
      <div className="flex flex-col gap-2">
        <Card><ProfileFields /></Card>
        <SettingsRows><DisplayNameSetting /><AwayEmailsSetting row /></SettingsRows>
      </div>
    </SettingsGroup></PowerPagePart>
    <PowerPagePart anchor="new-bots" listed={listed}><SettingsGroup label={t("settings.bots.newBots")} block="new-bots">
      <SettingsRows><NewBotEffortRow /><DefaultBotSettings simple /></SettingsRows>
    </SettingsGroup></PowerPagePart>
    {!(ctx.team && !ctx.admin) && <PowerSection anchor="remote-teammates"><AdminOnly><RemoteTeammatesSettings /></AdminOnly></PowerSection>}
    {!(ctx.team && !ctx.admin) && <PowerSection anchor="limits" also={["parallel", "group-turns", "tool-time", "keep-warm"]}><SettingsGroup label={t("settings.simple.more.limits")} block="limits">
      <SettingsRows selectWidth={160}>
        <div data-settings-block="group-turns" className="contents"><RoomTurnTimeoutSettings /></div>
        <div data-settings-block="tool-time" className="contents"><McpCallTimeoutSettings /></div>
        <ThreadConcurrencySettings />
        <div data-settings-block="keep-warm" className="contents"><CacheKeepWarmSettings /></div>
      </SettingsRows>
    </SettingsGroup></PowerSection>}
    {skillsLibraryEnabled(config) && <PowerPagePart anchor="skills" listed={listed}><div data-settings-block="skills"><SkillsSection /></div></PowerPagePart>}
  </>;
}

export function DesktopsPage({ listed }: { listed?: boolean }) {
  const { ctx, anchor } = useSettingsShell();
  const [details, setDetails] = useState(anchor === "desktop-details");
  return <>
    <PowerPagePart anchor="browser" listed={listed}><SettingsGroup label={t("settings.desktops.browserSection")} block="browser">
      <SettingsRows><BuiltInBrowserRow /><ServerSitesRow /><BrowserProxyRow />{ctx.power && <div data-settings-block="new-browser" className="contents"><NewBrowserSettings /></div>}</SettingsRows>
    </SettingsGroup></PowerPagePart>
    <PowerPagePart anchor="desktops" listed={listed}><AdminOnly><DesktopKinds /></AdminOnly></PowerPagePart>
    <PowerPagePart anchor="browser" listed={listed}><BrowserProfilesRow /></PowerPagePart>
    {ctx.power && (
      <AdminOnly>
        <SettingsDisclosureRow id="desktop-details" block="desktop-details" title={t("settings.desktops.detailsTitle")} subtitle={t("settings.desktops.detailsLine")}
          open={details} onToggle={() => setDetails((open) => !open)}>
          <div className="flex flex-col gap-6 px-4 py-4"><LocalComputerSection /></div>
        </SettingsDisclosureRow>
      </AdminOnly>
    )}
    {ctx.savedSteps && <PowerSection anchor="automation"><SettingsGroup label={t("settings.desktops.automation")} block="automation"><SettingsRows><SavedStepsRow /></SettingsRows></SettingsGroup><WorkflowsSection /><WatchSection /><ComputerSessionsSection /></PowerSection>}
  </>;
}

export function MoveSection() {
  const { ctx } = useSettingsShell();
  if (!ctx.here || !window.ogb?.cloudSendPage) return null;
  return <CloudKeepHere bridge={window.ogb.cloudSendPage} />;
}
