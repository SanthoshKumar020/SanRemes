import { useState } from "react";
import { applyDensity, readDensity, type Density } from "@/lib/density";
import { applyFontSize, readFontSize, type FontSize } from "@/lib/font-size";
import { readLandingPage, setLandingPage, type LandingPage } from "@/lib/landing-page";
import { t } from "@/lib/i18n";
import { Select } from "../Select";
import { SettingRow } from "../SettingsPrimitives";

export function DensityRow() {
  const [current, setCurrent] = useState<Density>(readDensity);
  return (
    <SettingRow title={t("settings.density.title")} subtitle={t("settings.density.line")}>
      <Select size="sm" className="w-full max-w-[240px]"
        value={current}
        aria-label={t("settings.density.aria")}
        onChange={(event) => {
          const id = event.target.value as Density;
          applyDensity(id);
          setCurrent(id);
        }}
      >
        <option value="comfortable">{t("settings.density.comfortable")}</option>
        <option value="compact">{t("settings.density.compact")}</option>
      </Select>
    </SettingRow>
  );
}

export function FontSizeRow() {
  const [current, setCurrent] = useState<FontSize>(readFontSize);
  return (
    <SettingRow title={t("settings.fontSize.title")} subtitle={t("settings.fontSize.line")}>
      <Select size="sm" className="w-full max-w-[240px]"
        value={current}
        aria-label={t("settings.fontSize.aria")}
        onChange={(event) => {
          const id = event.target.value as FontSize;
          applyFontSize(id);
          setCurrent(id);
        }}
      >
        <option value="standard">{t("settings.fontSize.standard")}</option>
        <option value="large">{t("settings.fontSize.large")}</option>
      </Select>
    </SettingRow>
  );
}

export function LandingPageRow() {
  const [current, setCurrent] = useState<LandingPage>(readLandingPage);
  return (
    <SettingRow title={t("settings.landingPage.title")} subtitle={t("settings.landingPage.line")}>
      <Select size="sm" className="w-full max-w-[240px]"
        value={current}
        aria-label={t("settings.landingPage.aria")}
        onChange={(event) => {
          const id = event.target.value as LandingPage;
          setLandingPage(id);
          setCurrent(id);
        }}
      >
        <option value="home">{t("settings.landingPage.home")}</option>
        <option value="chats">{t("settings.landingPage.chats")}</option>
        <option value="team">{t("settings.landingPage.team")}</option>
      </Select>
    </SettingRow>
  );
}

/** A setting the section names but the app does not have yet: named, never faked. */
export function UnavailableRow({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <SettingRow title={title} subtitle={subtitle}>
      <span className="shrink-0 text-[13px] leading-5 text-ink-tertiary">{t("settings.notYet")}</span>
    </SettingRow>
  );
}
