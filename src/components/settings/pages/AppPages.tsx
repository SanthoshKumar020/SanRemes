import { useState } from "react";
import { t } from "@/lib/i18n";
import { ChatWidthRow, FontRow, SidebarToolsLayoutRow } from "../../AppearanceSelectRows";
import { ColorUserBubblesRow, PinnedCirclesRow, ShowThreadsRow, ToolCallsRow, UniversalPinsRow } from "../../AppSettingsRows";
import { ChromeRailRow } from "../../ChromeRailToggle";
import { CustomThemesSettings } from "../../CustomThemesSettings";
import { DefaultBotSidebarRow } from "../../DefaultBotControls";
import { PinnedPanelsSettings } from "../../PinnedPanelsSettings";
import { PlaceLookRows } from "../../PlaceLookCard";
import { SettingRow, SettingsGroup, SettingsLinkRow, SettingsRows } from "../../SettingsPrimitives";
import { SkinPicker } from "../../SkinPicker";
import { useSkinChoice, ThemeRow } from "../../ThemeRow";
import { WindowFrameRow } from "../../WindowFrameRow";
import { resolveSkin, SKINS } from "@/lib/skins";
import { useSettingsShell } from "../settings-shell";
import { PlaceBadge } from "../SettingsNav";
import { AdvancedSection } from "../AdvancedSection";
import { DensityRow, FontSizeRow } from "../section-rows";

function ThemePickerRow({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const choice = useSkinChoice();
  const current = SKINS.find((skin) => skin.id === resolveSkin(choice))?.name;
  return (
    <SettingRow title={t("settings.theme.title")} subtitle={choice === "system" ? t("settings.simple.themes.followHint") : current}>
      <button type="button" className="ui-button" aria-expanded={open} data-settings-themes="" onClick={onToggle}>{t(open ? "settings.appearance.hideThemes" : "settings.simple.themes.browse")}</button>
    </SettingRow>
  );
}

export function AppearancePage() {
  const { ctx, place, go, anchor } = useSettingsShell();
  const [themes, setThemes] = useState(anchor === "themes");
  return <>
    <SettingsGroup label={t("settings.appearance.look")} block="look">
      <SettingsRows>
        <ThemeRow simple />
        <ThemePickerRow open={themes} onToggle={() => setThemes((open) => !open)} />
        {themes && <div data-settings-block="themes" className="p-4"><SkinPicker /></div>}
        <ColorUserBubblesRow simple />
        <DensityRow />
        {!ctx.client && <SettingsLinkRow title={t("placeLook.sidebarColor")} value={place.name} badge={<PlaceBadge place={place} size={14} />} onClick={() => go("appearance", "sidebar")} data={{ "data-settings-door": "sidebar-color" }} />}
      </SettingsRows>
    </SettingsGroup>
    <SettingsGroup label={t("settings.overview.sidebar")} block="sidebar">
      <SettingsRows><PlaceLookRows /><DefaultBotSidebarRow simple /></SettingsRows>
    </SettingsGroup>
    <CustomThemesSettings />
    <SettingsGroup label={t("settings.appearance.chat")} block="chat">
      <SettingsRows>
        {!ctx.client && <ToolCallsRow />}
        <FontSizeRow />
        {ctx.advanced && <ChatWidthRow />}
        {ctx.advanced && <FontRow />}
      </SettingsRows>
    </SettingsGroup>
    {/* Simple keeps the Look card and Tool calls; the window's layout is Advanced. */}
    <AdvancedSection anchor="appearance"><SettingsGroup label={t("settings.appearance.layout")} block="appearance">
      <SettingsRows>
        <ChromeRailRow />
        <WindowFrameRow />
        <ShowThreadsRow />
        <SidebarToolsLayoutRow />
        <PinnedCirclesRow />
        <UniversalPinsRow />
      </SettingsRows>
    </SettingsGroup></AdvancedSection>
    {ctx.advanced && <PinnedPanelsSettings />}
  </>;
}
