import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { t } from "@/lib/i18n";
import {
  APP_NAME, APP_REPOSITORY, DOCS_URL, FEEDBACK_URL, HELP_CENTER_URL, LICENSE_URL, RELEASES_URL,
  appVersion, desktopAppVersion, openExternalLink, platformLabel, teamPeoplePage,
} from "@/lib/app-links";
import { aboutVersionLines } from "@/lib/about-version";
import { productName } from "@/lib/brand";
import { CALL_MODES, callModeHint, effectiveCallMode, setCallMode, useCallMode, type CallMode } from "@/lib/call-mode";
import { callCapabilityHelp } from "@/lib/call-capability";
import {
  filterShortcutGroups, isMacPlatform, shortcutCategory, shortcutDescription, shortcutGroupsFor,
  shortcutKeysForPlatform, type ShortcutItem,
} from "@/lib/keyboard-shortcuts";
import { useOtherServerName } from "@/lib/other-server";
import { useSendKey } from "@/lib/send-key";
import { listensHere, missingListenKey, speechBridge } from "@/lib/speech";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { useTeamPeople } from "@/state/team-people";
import { useDesktopCapabilities } from "../../DesktopCapabilities";
import { ConnectedWorkspacesSettings } from "../../ConnectedWorkspacesSettings";
import { CustomDomainSettings } from "../../CustomDomainSettings";
import { DiagnosticsRow } from "../../DiagnosticsRow";
import { SetupHealthCheck } from "../../SetupHealthCheck";
import { LendComputerSwitch } from "../../LendComputerSwitch";
import { ServerUpdateRow } from "../../ServerUpdateRow";
import { TalkShortcutRow } from "../../TalkShortcutRow";
import { DictationShortcutRow } from "../../DictationShortcutRow";
import { AnalyticsRow } from "../../AnalyticsRow";
import { OffTheGridRow } from "../../OffTheGridRow";
import { LangfuseRow } from "../../LangfuseRow";
import { OpenAtLoginRow } from "../../OpenAtLoginRow";
import { DeviceNotificationsRow, NotificationFeedRow, NotificationSoundsRow } from "../../NotificationSettingsRows";
import { FollowUpRow, LanguageRow, ReplayTourRow, SendKeyRow, UpdatesRow } from "../../AppSettingsRows";
import { openBotSettings } from "../../bot-panel/panel-link";
import { Select } from "../../Select";
import { Card, SettingRow, SettingsGroup, SettingsLinkRow, SettingsRows, Switch } from "../../SettingsPrimitives";
import { AppIcon, PlaceBadge } from "../SettingsNav";
import { InertRow, useSwitchToComputer } from "../inert";
import { PowerSection } from "../PowerSection";
import { useOtherPlaces, versionLine } from "../settings-context";
import { useSettingsShell } from "../settings-shell";
import {
  botsListed, dataListed, desktopsListed, installationsListed, peopleListed, storageListed, transferListed,
} from "../settings-index";
import { LandingPageRow, UnavailableRow } from "../section-rows";
import { AppearancePage } from "./AppPages";
import { AccountPage } from "./AccountPages";
import { DevicesPage } from "./DevicesPage";
import { FeaturesPage } from "./FeaturesPage";
import { StoragePage } from "./StoragePage";
import { AiPage, BotsPage, DesktopsPage } from "./PlacePages";
import { DataPage, ImportExportPage, InstallationsPage, PeoplePage, SafetySection, SpendingPage, VaultPage } from "./DataPages";
import { PluginsPanel } from "../../PluginsPanel";
import { ConnectorHubSettings } from "../../ConnectorHubSettings";

const BOTS_ANCHORS = ["awake", "about-you", "new-bots", "remote-teammates", "limits", "parallel", "group-turns", "tool-time", "keep-warm", "skills"];
const DESKTOPS_ANCHORS = ["browser", "desktops", "automation", "desktop-details", "new-browser"];
const DATA_ANCHORS = ["storage", "activity"];
const TRANSFER_ANCHORS = ["bring-in", "take-out", "grok-move", "ai-apps", "backup-import", "backup-export", "move"];

export function GeneralSection() {
  const { ctx, place, go } = useSettingsShell();
  const desk = ctx.desktop && !ctx.client;
  return <>
    <SettingsGroup label={t("settings.app.languageNotifications")} block="typing"
      footnote={!ctx.client && <>{t("settings.general.awayEmails")}{" "}<button type="button" className="cursor-pointer text-accent-text hover:underline" onClick={() => go("team-defaults", "about-you")}>{`${place.name} › ${t("settings.page.bots")}`}</button></>}>
      <SettingsRows selectWidth={208}>
        <LanguageRow simple />
        <div data-settings-block="notifications" className="contents"><DeviceNotificationsRow simple /><NotificationFeedRow simple /></div>
      </SettingsRows>
    </SettingsGroup>
    <PowerSection anchor="typing"><SettingsGroup label={t("settings.simple.group.typing")} block="typing-more">
      <SettingsRows selectWidth={208}>
        <SendKeyRow simple />
        <FollowUpRow simple />
      </SettingsRows>
    </SettingsGroup></PowerSection>
    <SettingsGroup label={t("settings.general.startup")} block="startup">
      <SettingsRows><LandingPageRow /></SettingsRows>
    </SettingsGroup>
    {desk && <PowerSection anchor="open-at-login"><SettingsGroup block="open-at-login">
      <SettingsRows>{window.ogb?.openAtLogin ? <OpenAtLoginRow simple /> : <InertRow title={t("settings.openAtLogin.title")} control={<Switch checked={false} tabIndex={-1} aria-label={t("settings.openAtLogin.title")} />} />}</SettingsRows>
    </SettingsGroup></PowerSection>}
    <PowerSection anchor="privacy"><SettingsGroup label={t("settings.general.privacy")} block="privacy">
      <SettingsRows><AnalyticsRow simple /><LangfuseRow simple /><OffTheGridRow simple /></SettingsRows>
    </SettingsGroup></PowerSection>
    <AccountPage />
  </>;
}

/** A team's people, on the team's Cloud page: who can invite, and the owner's seat count. */
function TeamPeopleCard({ team, admin, owner = false }: { team: { id: string; name: string; cloudPage?: string }; admin: boolean; owner?: boolean }) {
  const invite = admin || owner ? teamPeoplePage(team, "invite") : null, seats = owner ? teamPeoplePage(team, "seats") : null;
  const body = owner ? "cloudAccount.teamPeopleOwner" : admin ? "cloudAccount.teamPeopleAdmin" : "cloudAccount.teamPeopleAsk";
  return <Card title={t("cloudAccount.teamPeopleTitle")}>
    <div data-cloud-plan="team" className="flex flex-col items-start gap-3">
      <p className="text-[13px] text-ink-secondary">{t(body, { team: team.name })}</p>
      {invite && <div className="flex flex-wrap gap-2">
        <a className="ui-button" href={invite} target="_blank" rel="noreferrer" data-team-invite="">{t("cloudAccount.teamPeopleInvite")}</a>
        {seats && <a className="ui-button" href={seats} target="_blank" rel="noreferrer" data-team-seats="">{t("cloudAccount.teamPeopleSeats")}</a>}
      </div>}
    </div>
  </Card>;
}

export function AppearanceSection() {
  return <AppearancePage />;
}

export function AiModelsSection() {
  return <>
    <AiPage />
    <SpendingPage />
    <SettingsGroup block="not-yet">
      <SettingsRows>
        <div data-settings-block="json-mode" className="contents"><UnavailableRow title={t("settings.aiModels.jsonMode")} subtitle={t("settings.aiModels.jsonModeLine")} /></div>
        <div data-settings-block="model-ranking" className="contents"><UnavailableRow title={t("settings.aiModels.modelRanking")} subtitle={t("settings.aiModels.modelRankingLine")} /></div>
      </SettingsRows>
    </SettingsGroup>
  </>;
}

export function TeamDefaultsSection() {
  const { ctx, anchor } = useSettingsShell();
  const dispatch = useStoreDispatch();
  const team = useStoreSelector((state) => state.config?.team);
  const teamOwner = useTeamPeople()?.me?.role === "owner";
  const bot = useStoreSelector((state) => state.bots.find((candidate) => candidate.id === state.selectedId));
  const showBots = anchor === null || botsListed(ctx) || BOTS_ANCHORS.includes(anchor);
  return <>
    {showBots && <BotsPage listed={botsListed(ctx)} />}
    {peopleListed(ctx) && <PeoplePage />}
    {ctx.desktop && ctx.cloud && team && team.cloudPage && <div data-settings-block="people-and-plan"><TeamPeopleCard team={team} admin={ctx.admin} owner={teamOwner} /></div>}
    <SettingsGroup block="bot-settings">
      <SettingsRows>
        {bot ? (
          <SettingsLinkRow title={t("clarity.boundary.botSettings.title")} subtitle={t("clarity.boundary.botSettings.line")} value={bot.name}
            scope={{ kind: "bot", botName: bot.name }}
            onClick={() => openBotSettings(dispatch, "overview", { botId: bot.id })} />
        ) : (
          <SettingRow title={t("clarity.boundary.botSettings.title")} subtitle={t("clarity.boundary.botSettings.line")} scope={{ kind: "bot" }}>{null}</SettingRow>
        )}
        <SettingRow title={t("clarity.boundary.teamSettings.title")} subtitle={t("clarity.boundary.teamSettings.line")} scope={{ kind: "place" }}>{null}</SettingRow>
      </SettingsRows>
    </SettingsGroup>
  </>;
}

/** A Cloud's page in the desktop window: the places list reads the rail through the workspaces bridge, which works on
 * every page; only the environments on this computer need This computer's own page. */
function PlacesFromHere() {
  const { place, ctx } = useSettingsShell();
  const others = useOtherPlaces("app");
  const workspaces = window.ogb?.workspaces;
  if (!workspaces) return null;
  return <>
    <SettingsGroup label={t("settings.app.computers")} description={t("settings.app.computersLine")} block="your-computers">
      <SettingsRows icons>
        <SettingRow title={place.name} leading={<PlaceBadge place={place} size={24} />} subtitle={t("servers.managed")}>
          <span className="text-[13px] leading-5 text-ink-secondary">{t("servers.current")}</span>
        </SettingRow>
        {/* On a server's own page: the same switch its row has on This computer's page. */}
        {window.ogb?.lendComputer && <LendComputerSwitch id={null} className="mx-4 mb-3 ms-[60px]" />}
        {others.map((other) => (
          <SettingRow key={other.key} title={other.name} leading={<PlaceBadge place={{ kind: other.kind === "computer" ? "computer" : "cloud", name: other.name, color: other.color }} size={24} />}
            subtitle={other.kind === "computer" ? t("servers.localHint") : undefined}>
            <button type="button" className="ui-button" data-place-switch={other.key} onClick={other.open}>{t("servers.switch")}</button>
          </SettingRow>
        ))}
        {workspaces.add && <SettingsLinkRow title={t("connect.otherTitle")} leading={<span className="flex size-8 items-center justify-center rounded-full bg-ink/[0.05] text-ink-secondary"><Plus size={18} aria-hidden="true" /></span>}
          onClick={() => void workspaces.add?.("address")} data={{ "data-server-connect": "" }} />}
      </SettingsRows>
    </SettingsGroup>
    {ctx.power && <SettingsGroup label={t("connectedWorkspaces.localTitle")} block="environments">
      <SettingsRows><InertRow title={t("connectedWorkspaces.newEnvironment")} /></SettingsRows>
    </SettingsGroup>}
  </>;
}

export function ComputersSection() {
  const { ctx, anchor } = useSettingsShell();
  const showDesktops = anchor === null || desktopsListed(ctx) || DESKTOPS_ANCHORS.includes(anchor);
  return <>
    <DevicesPage />
    {showDesktops && <DesktopsPage listed={desktopsListed(ctx)} />}
    {installationsListed(ctx) && <InstallationsPage />}
    {ctx.desktop && (window.ogb?.environments
      ? <ConnectedWorkspacesSettings label={t("settings.app.computers")} description={t("settings.app.computersLine")} />
      : !ctx.client && <PlacesFromHere />)}
  </>;
}

export function ConnectedAppsSection() {
  return <>
    <PluginsPanel inline />
    <PowerSection anchor="connector-hub"><SettingsGroup label={t("settings.connectorHub.title")} description={t("settings.connectorHub.line")} block="connector-hub"><ConnectorHubSettings /></SettingsGroup></PowerSection>
  </>;
}

function CallModeRow() {
  const { capabilities, ready } = useDesktopCapabilities();
  const config = useStoreSelector((state) => state.config);
  const stored = useCallMode();
  // As the call button: where this device cannot listen in turns, a call is always Live.
  const turnsHere = !ready || listensHere(capabilities, config);
  const mode = effectiveCallMode(stored, { turnsHere, canLive: true });
  const turnsHelp = turnsHere ? null : callCapabilityHelp(capabilities, Boolean(speechBridge(config)?.speechStart), missingListenKey(capabilities, config));
  return (
    <SettingRow title={t("call.mode.menu")} subtitle={turnsHelp ? `${turnsHelp.label}. ${turnsHelp.reason}` : callModeHint(mode, { config })}>
      <Select size="sm" className="w-full max-w-[240px]" value={mode} aria-label={t("call.mode.menu")}
        onChange={(event) => setCallMode(event.target.value as CallMode)}>
        {CALL_MODES.map((entry) => (
          <option key={entry.id} value={entry.id} disabled={entry.id === "turns" && turnsHelp !== null}>{t(entry.label)}</option>
        ))}
      </Select>
    </SettingRow>
  );
}

export function VoiceSoundSection() {
  const dispatch = useStoreDispatch();
  const bot = useStoreSelector((state) => state.bots.find((candidate) => candidate.id === state.selectedId));
  return <>
    <SettingsGroup label={t("settings.voiceSound.dictation")} block="talk">
      <SettingsRows>
        {window.ogb?.talkShortcut ? <TalkShortcutRow /> : <InertRow title={t("settings.search.talk")} control={<span className="text-[13px] leading-5 text-ink-secondary">{t("settings.general.talkOff")}</span>} />}
        {window.ogb?.dictationShortcut ? <DictationShortcutRow /> : <InertRow title={t("settings.search.dictation")} control={<span className="text-[13px] leading-5 text-ink-secondary">{t("settings.general.talkOff")}</span>} />}
      </SettingsRows>
    </SettingsGroup>
    <SettingsGroup label={t("settings.voiceSound.sounds")} block="sounds">
      <SettingsRows><NotificationSoundsRow simple /></SettingsRows>
    </SettingsGroup>
    <SettingsGroup label={t("call.mode.menu")} block="call">
      <SettingsRows><CallModeRow /></SettingsRows>
    </SettingsGroup>
    {bot && <SettingsGroup block="bot-voice" scope={{ kind: "bot", botName: bot.name }}>
      <SettingsRows>
        <SettingsLinkRow title={t("settings.voice.botVoice")} subtitle={t("settings.voice.botVoiceLine")} value={bot.name}
          scope={{ kind: "bot", botName: bot.name }}
          onClick={() => openBotSettings(dispatch, "voice", { botId: bot.id })} />
      </SettingsRows>
    </SettingsGroup>}
  </>;
}

export function PrivacyDataSection() {
  const { ctx, anchor } = useSettingsShell();
  const showData = anchor === null || dataListed(ctx) || DATA_ANCHORS.includes(anchor);
  const showTransfer = anchor === null || transferListed(ctx) || TRANSFER_ANCHORS.includes(anchor);
  return <>
    <VaultPage />
    {showData && <DataPage listed={dataListed(ctx)} />}
    {showTransfer && <ImportExportPage />}
    {storageListed(ctx) && <StoragePage />}
    <SafetySection listed={dataListed(ctx)} />
  </>;
}

export function FeaturesSection() {
  return <FeaturesPage />;
}

function ShortcutRow({ item, isMac }: { item: ShortcutItem; isMac: boolean }) {
  const keys = shortcutKeysForPlatform(item, isMac);
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-[13px] text-ink">{shortcutDescription(item)}</span>
      <div className="flex shrink-0 items-center gap-1">
        {keys.map((key, index) => (
          <kbd key={index} className="inline-flex min-w-[22px] items-center justify-center rounded-md border border-hairline/60 bg-control px-1.5 py-0.5 font-mono text-[12px] font-semibold text-ink shadow-xs">
            {key}
          </kbd>
        ))}
      </div>
    </div>
  );
}

export function ShortcutsSection() {
  const [query, setQuery] = useState("");
  const sendKey = useSendKey();
  const isMac = isMacPlatform();
  const groups = filterShortcutGroups(shortcutGroupsFor(sendKey), query, isMac);
  return <>
    <div className="flex items-center gap-2 rounded-xl border border-hairline/40 bg-inset px-3 py-1.5 focus-within:border-focus">
      <Search size={14} className="shrink-0 text-ink-secondary" aria-hidden="true" />
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("shortcuts.searchPlaceholder")}
        aria-label={t("shortcuts.search")} className="w-full bg-transparent text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none" />
    </div>
    {groups.length === 0 ? (
      <p className="px-1 py-8 text-center text-[13px] text-ink-secondary">{t("shortcuts.noMatch", { query })}</p>
    ) : groups.map((group) => (
      <div key={group.category} className="flex flex-col gap-1">
        <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">{shortcutCategory(group)}</h3>
        <div className="flex flex-col divide-y divide-hairline/20 rounded-xl border border-hairline/30 bg-card/40 px-3 py-1">
          {group.items.map((item) => <ShortcutRow key={item.id} item={item} isMac={isMac} />)}
        </div>
      </div>
    ))}
    <SettingsGroup block="rebind">
      <SettingsRows>
        <UnavailableRow title={t("settings.shortcuts.rebind")} subtitle={t("settings.shortcuts.rebindLine")} />
      </SettingsRows>
    </SettingsGroup>
    <p className="px-1 text-[12px] leading-5 text-ink-secondary">
      {t("shortcuts.openHintBefore")} <kbd className="rounded bg-control px-1 py-0.5 font-mono text-[11px]">?</kbd> {t("shortcuts.openHintAfter")}
    </p>
  </>;
}

export function AdvancedSettingsSection() {
  const { ctx, place } = useSettingsShell();
  const desk = ctx.desktop && !ctx.client;
  return <>
    {desk && <PowerSection anchor="diagnostics"><SettingsGroup label={t("settings.app.diagnostics")} block="diagnostics">
      <SettingsRows>{window.ogb?.exportDiagnostics ? <DiagnosticsRow simple /> : <InertRow title={t("settings.app.diagnostics")}
        control={<button type="button" className="ui-button" tabIndex={-1}>{t("settings.diagnostics.export")}</button>} />}</SettingsRows>
    </SettingsGroup></PowerSection>}
    {place.kind === "server" && !ctx.client && <PowerSection anchor="setup-health"><SetupHealthCheck /></PowerSection>}
    {place.kind === "server" && !ctx.client && <PowerSection anchor="address"><CustomDomainSettings /></PowerSection>}
    <SettingsGroup label={t("settings.advanced.developer")} block="developer">
      <SettingsRows>
        <div data-settings-block="mcp-server" className="contents"><UnavailableRow title={t("settings.advanced.mcpServer")} subtitle={t("settings.advanced.mcpServerLine")} /></div>
        <div data-settings-block="internal-endpoints" className="contents"><UnavailableRow title={t("settings.advanced.internalEndpoints")} subtitle={t("settings.advanced.internalEndpointsLine")} /></div>
        <div data-settings-block="reset-options" className="contents"><UnavailableRow title={t("settings.advanced.resetOptions")} subtitle={t("settings.advanced.resetOptionsLine")} /></div>
      </SettingsRows>
    </SettingsGroup>
  </>;
}

export function AboutSection() {
  const { ctx, place, go } = useSettingsShell();
  const computer = useSwitchToComputer();
  const server = useOtherServerName();
  const appVersionLine = versionLine(desktopAppVersion());
  const lines = aboutVersionLines({ app: { version: desktopAppVersion() }, bundle: appVersion(), platform: platformLabel(window.ogb?.platform), server });
  return <>
    {ctx.desktop && (
      <SettingsGroup label={t("settings.updates.title")} block="updates">
        <SettingsRows>
          {window.ogb?.updater ? <UpdatesRow title={appVersionLine} />
            // On the app's own page with no updater (a package or store build), the version is live and says why
            // there is no button; only another place's page names This computer.
            : ctx.home || ctx.client ? <SettingRow title={appVersionLine} subtitle={t("settings.updates.fromPackage")}>{null}</SettingRow>
              : <InertRow title={appVersionLine} reason={t("settings.inert.checkFromHere", { place: computer.name })}
                control={<button type="button" className="ui-button" tabIndex={-1}>{t("settings.updates.check")}</button>} />}
        </SettingsRows>
      </SettingsGroup>
    )}
    {place.kind === "server" && !ctx.client && !window.ogb?.updater && <SettingsGroup label={t("settings.updates.title")} block="updates"><SettingsRows><ServerUpdateRow title={versionLine()} /></SettingsRows></SettingsGroup>}
    <SettingsGroup block="about">
      <SettingsRows>
        <SettingRow title={productName()} subtitle={lines[0]} leading={<AppIcon size={32} />}>
          {lines[1] ? <span className="text-[13px] leading-5 text-ink-secondary">{lines[1]}</span> : null}
        </SettingRow>
        <SettingRow title={t("about.tagline", { app: APP_NAME })}>{null}</SettingRow>
        <SettingsLinkRow title={t("about.docs")} external onClick={() => void openExternalLink(DOCS_URL)} />
        <SettingsLinkRow title={t("about.releases")} external onClick={() => void openExternalLink(RELEASES_URL)} />
        <SettingsLinkRow title={t("about.license")} external onClick={() => void openExternalLink(LICENSE_URL)} />
        <SettingsLinkRow title="GitHub" external onClick={() => void openExternalLink(APP_REPOSITORY)} />
      </SettingsRows>
    </SettingsGroup>
    <SettingsGroup label={t("sidebar.menu.helpShort")} block="help">
      <SettingsRows>
        <SettingsLinkRow title={t("sidebar.menu.help")} external onClick={() => void openExternalLink(HELP_CENTER_URL)} />
        <SettingsLinkRow title={t("sidebar.menu.shortcuts")} onClick={() => go("shortcuts")} />
        {ctx.power && <SettingsLinkRow title={t("sidebar.menu.feedback")} external onClick={() => void openExternalLink(FEEDBACK_URL)} />}
        {ctx.power && !ctx.client && <ReplayTourRow />}
      </SettingsRows>
    </SettingsGroup>
  </>;
}
