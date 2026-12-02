import { useState } from "react";
import { approvalModeFor } from "../../../../shared/approval-mode";
import { t } from "@/lib/i18n";
import { approvalModeOptions } from "@/lib/approval-mode-options";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { ActivitySection } from "../../ActivitySection";
import { AdminOnly } from "../../AdminOnly";
import { AttachmentStorageSettings } from "../../AttachmentStorageSettings";
import { AccessOverview } from "../../bot-access/AccessOverview";
import { openBotSettings } from "../../bot-panel/panel-link";
import { CompanyBackupSettings } from "../../CompanyBackupSettings";
import { GovernanceAuditSettings } from "../../GovernanceAuditSettings";
import { ImportSettings } from "../../ImportSettings";
import { CommandAllowlistDialog } from "../../lazy-screens";
import { PeopleSection } from "../../PeopleSection";
import { SettingRow, SettingsGroup, SettingsLinkRow, SettingsRows } from "../../SettingsPrimitives";
import { ThreadCleanupSettings } from "../../ThreadCleanupSettings";
import { UsageSection } from "../../UsageSection";
import { VaultSettings } from "../../VaultSettings";
import { WorkspaceBackupSettings } from "../../WorkspaceBackupSettings";
import { WorkspacesSection } from "../../WorkspacesSection";
import { PowerPagePart } from "../PowerSection";
import { useSettingsShell } from "../settings-shell";
import { MoveSection } from "./PlacePages";
import { SafetyDashboard } from "./SafetyDashboard";

export function VaultPage() {
  return <div data-settings-block="saved" className="flex flex-col gap-6"><VaultSettings /></div>;
}

export function SpendingPage() {
  return <div data-settings-block="summary" className="flex flex-col gap-6"><AdminOnly note="settings.adminOnly.usage"><UsageSection /></AdminOnly></div>;
}

export function ImportExportPage() {
  return <AdminOnly>
    <WorkspaceBackupSettings layout={({ importRow, exportRow }) => <>
      <SettingsGroup label={t("settings.data.bringIn")} block="bring-in">
        <ImportSettings>{importRow}</ImportSettings>
      </SettingsGroup>
      <SettingsGroup label={t("settings.data.takeOut")} block="take-out">
        <SettingsRows>{exportRow}</SettingsRows>
        <CompanyBackupSettings />
      </SettingsGroup>
      <MoveSection />
    </>} />
  </AdminOnly>;
}

/** `listed` is the Privacy & Data section's own listing of the data source, so an anchor-opened page part does not
 * leak the other Power-only parts into Simple. */
export function DataPage({ listed }: { listed?: boolean }) {
  const { ctx } = useSettingsShell();
  return <>
    <PowerPagePart anchor="storage" listed={listed}><SettingsGroup label={t("settings.data.storage")} block="storage">
      <SettingsRows><AttachmentStorageSettings /></SettingsRows>
    </SettingsGroup></PowerPagePart>
    {ctx.power && <ThreadCleanupSettings />}
  </>;
}

/** One place for permissions, allowlists and the audit log. Approval modes and allowlists are per bot, so the
 * rows show the selected bot's and open its panel, where they live; the dashboard below reads every bot's
 * permissions at once, and the log is this place's own, for admins. */
export function SafetySection({ listed }: { listed?: boolean }) {
  const { ctx } = useSettingsShell();
  const dispatch = useStoreDispatch();
  const bot = useStoreSelector((state) => state.bots.find((candidate) => candidate.id === state.selectedId));
  const ownerOrAdmin = useOwnerOrAdmin();
  const [allowlistBot, setAllowlistBot] = useState<{ id: string; name: string } | null>(null);
  const mode = bot ? approvalModeFor(bot) : undefined;
  const modeChip = mode ? approvalModeOptions().find((option) => option.mode === mode)?.chip : undefined;
  return <>
    <SettingsGroup label={t("clarity.safety.title")} description={t("clarity.safety.line")} block="safety"
      scope={{ kind: "bot", botName: bot?.name }}
      footnote={t("clarity.safety.perBot")}>
      <SettingsRows>
        {bot ? (
          <SettingsLinkRow title={t("clarity.safety.approval.title")}
            subtitle={t("clarity.safety.approval.line", { bot: bot.name })} value={modeChip}
            onClick={() => openBotSettings(dispatch, "permissions", { botId: bot.id })} />
        ) : (
          <SettingRow title={t("clarity.safety.approval.title")} subtitle={t("clarity.safety.noBot.line")}>{null}</SettingRow>
        )}
        {bot && ownerOrAdmin === true ? (
          <SettingsLinkRow title={t("clarity.safety.allowlist.title")}
            subtitle={t("clarity.safety.allowlist.line", { bot: bot.name })}
            onClick={() => setAllowlistBot({ id: bot.id, name: bot.name })} />
        ) : (
          <SettingRow title={t("clarity.safety.allowlist.title")}
            subtitle={bot ? t("clarity.safety.allowlist.line", { bot: bot.name }) : t("clarity.safety.noBot.line")}>{null}</SettingRow>
        )}
      </SettingsRows>
    </SettingsGroup>
    {allowlistBot && <CommandAllowlistDialog botId={allowlistBot.id} botName={allowlistBot.name} onClose={() => setAllowlistBot(null)} />}
    <SafetyDashboard />
    {ctx.admin && <PowerPagePart anchor="activity" listed={listed}><ActivitySection /></PowerPagePart>}
    {ctx.admin && <PowerPagePart anchor="governance-audit" listed={listed}><GovernanceAuditSettings /></PowerPagePart>}
  </>;
}

export function PeoplePage() {
  const { ctx } = useSettingsShell();
  return <>
    {!ctx.desktop && !ctx.cloud && <SettingsGroup label={t("settings.people.members")} block="members" scope={{ kind: "place" }}><PeopleSection /></SettingsGroup>}
    {ctx.team && <SettingsGroup label={t("settings.section.botAccess")} block="bot-access" scope={{ kind: "place" }}
      footnote={!ctx.desktop ? t("settings.people.activityIn") : undefined}><AccessOverview /></SettingsGroup>}
  </>;
}

export function InstallationsPage() {
  return <WorkspacesSection />;
}
