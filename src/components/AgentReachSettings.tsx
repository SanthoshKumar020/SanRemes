import { useRef, useState } from "react";
import { api, type ConfigStatus } from "@/state/store";
import { t } from "@/lib/i18n";
import { SettingRow, SettingsRows, Switch } from "./SettingsPrimitives";
import { sameFields, useStoreDispatch, useStoreSelector } from "@/state/store-select";

/** The channels Agent Reach reads with no login, in the order the CLI lists them. */
const FREE_CHANNELS = [
  { id: "web", name: "Web" },
  { id: "youtube", name: "YouTube" },
  { id: "github", name: "GitHub" },
  { id: "v2ex", name: "V2EX" },
  { id: "bilibili", name: "Bilibili" },
] as const;

/** The channels that need a login: off until the person turns each one on, after signing in to it themselves. */
const LOGIN_CHANNELS = [
  { id: "reddit", name: "Reddit" },
  { id: "linkedin", name: "LinkedIn" },
  { id: "xiaohongshu", name: "XiaoHongShu" },
  { id: "xueqiu", name: "Xueqiu" },
  { id: "boss", name: "Boss Zhipin" },
  { id: "xiaoyuzhou", name: "Xiaoyuzhou" },
  { id: "twitter", name: "X (Twitter)" },
  { id: "facebook", name: "Facebook" },
  { id: "instagram", name: "Instagram" },
] as const;

/** Settings → AI & models → Agent Reach: the free local research CLI, and which of its login channels a bot may read.
 * A channel's switch saves at once; the CLI itself is installed by the person, never by SanRemes. */
export function AgentReachSettings() {
  const state = useStoreSelector((s) => ({ config: s.config }), sameFields), dispatch = useStoreDispatch();
  const [draft, setDraft] = useState<Record<string, boolean> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const reach = state.config?.agentReach;
  const channels = draft ?? reach?.channels ?? {};
  const save = async (next: Record<string, boolean>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const config = await api<ConfigStatus>("/api/config", {
        method: "PUT",
        body: JSON.stringify({ agentReach: { channels: next } }),
      });
      dispatch({ type: "configStatus", config });
      setDraft(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.agentReach.error"));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const toggle = (channel: string) => {
    const next = { ...channels, [channel]: !channels[channel] };
    setDraft(next);
    setError("");
    void save(next);
  };
  const status = error ? <span role="alert" className="text-danger">{error}</span>
    : saving ? <span role="status">{t("settings.threads.saving")}</span> : undefined;
  return (
    <SettingsRows>
      <SettingRow title={t("settings.agentReach.statusTitle")}
        subtitle={reach?.available
          ? reach.version ? t("settings.agentReach.installed", { version: reach.version }) : t("settings.agentReach.installedNoVersion")
          : t("settings.agentReach.notInstalled")}>{null}</SettingRow>
      <SettingRow title={t("settings.agentReach.freeTitle")} subtitle={FREE_CHANNELS.map((channel) => channel.name).join(", ")}>{null}</SettingRow>
      <SettingRow title={t("settings.agentReach.loginTitle")} subtitle={t("settings.agentReach.loginLine")}>{null}</SettingRow>
      {LOGIN_CHANNELS.map((channel) => (
        <SettingRow key={channel.id} title={channel.name}>
          <Switch
            checked={channels[channel.id] === true}
            aria-label={t("settings.agentReach.switch", { channel: channel.name })}
            disabled={!reach?.available || saving}
            onClick={() => toggle(channel.id)}
            className="disabled:cursor-not-allowed"
          />
        </SettingRow>
      ))}
      <SettingRow title={t("settings.agentReach.warnTitle")} subtitle={t("settings.agentReach.warnCookies")}>{null}</SettingRow>
      <SettingRow title={t("settings.agentReach.warnUntrustedTitle")} subtitle={t("settings.agentReach.warnUntrusted")}>{null}</SettingRow>
      <SettingRow title={t("settings.agentReach.warnReadOnlyTitle")} subtitle={t("settings.agentReach.warnReadOnly")} message={status}>{null}</SettingRow>
    </SettingsRows>
  );
}
