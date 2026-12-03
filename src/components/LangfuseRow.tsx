import { useState } from "react";
import { api, type ConfigStatus } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { t } from "@/lib/i18n";
import { SETTINGS_INPUT, SettingRow, SettingsField, Switch } from "./SettingsPrimitives";

const LANGFUSE_DOC_URL = "https://github.com/SanthoshKumar020/SanRemes/blob/main/docs/langfuse.md";

export function LangfuseRow({ simple = false }: { simple?: boolean }) {
  const langfuse = useStoreSelector((s) => s.config?.langfuse);
  const dispatch = useStoreDispatch();
  const on = langfuse?.enabled === true;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [url, setUrl] = useState("");

  const save = async (patch: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      const config = await api<ConfigStatus>("/api/config", { method: "PUT", body: JSON.stringify(patch), timeoutMs: 10_000 });
      dispatch({ type: "configStatus", config });
      return true;
    } catch {
      setError(true);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveKeys = async () => {
    const patch: Record<string, string> = {};
    if (publicKey.trim()) patch.publicKey = publicKey.trim();
    if (secretKey.trim()) patch.secretKey = secretKey.trim();
    if (url.trim()) patch.url = url.trim();
    if (!Object.keys(patch).length) return;
    if (await save({ langfuse: patch })) {
      setPublicKey("");
      setSecretKey("");
      setUrl("");
      setSaved(true);
    }
  };

  const subtitle = (
    <>
      {t(simple ? "settings.simple.langfuse" : "settings.langfuse.subtitle")}{" "}
      <a href={LANGFUSE_DOC_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
        {t("settings.analytics.link")}
      </a>
    </>
  );
  return (
    <>
      <SettingRow title={t("settings.langfuse.title")} subtitle={subtitle}>
        <Switch
          checked={on}
          aria-label={t("settings.langfuse.aria")}
          disabled={busy}
          onClick={() => void save({ langfuse: { enabled: !on } })}
        />
      </SettingRow>
      <div className="flex flex-col gap-2 px-4 pb-3">
        <SettingsField label={t("settings.langfuse.publicKey")}>
          <input
            type="password"
            value={publicKey}
            onChange={(event) => { setPublicKey(event.target.value); setSaved(false); }}
            placeholder={langfuse?.publicKeyConfigured ? t("settings.langfuse.keySaved") : t("settings.langfuse.publicKeyPlaceholder")}
            aria-label={t("settings.langfuse.publicKey")}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            className={SETTINGS_INPUT}
          />
        </SettingsField>
        <SettingsField label={t("settings.langfuse.secretKey")}>
          <input
            type="password"
            value={secretKey}
            onChange={(event) => { setSecretKey(event.target.value); setSaved(false); }}
            placeholder={langfuse?.secretKeyConfigured ? t("settings.langfuse.keySaved") : t("settings.langfuse.secretKeyPlaceholder")}
            aria-label={t("settings.langfuse.secretKey")}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            className={SETTINGS_INPUT}
          />
        </SettingsField>
        <SettingsField label={t("settings.langfuse.url")} hint={t("settings.langfuse.urlHelp")}>
          <input
            type="text"
            value={url || langfuse?.url || ""}
            onChange={(event) => { setUrl(event.target.value); setSaved(false); }}
            placeholder={t("settings.langfuse.urlPlaceholder")}
            aria-label={t("settings.langfuse.url")}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            className={SETTINGS_INPUT}
          />
        </SettingsField>
        <span className="flex items-center justify-end gap-2">
          <button type="button" data-langfuse-save className="ui-button ui-button-md rounded-full" disabled={busy || (!publicKey.trim() && !secretKey.trim() && !url.trim())} onClick={() => void saveKeys()}>
            {t("common.save")}
          </button>
        </span>
        <div className="text-[12px] leading-4 empty:hidden" role="status">
          {saved && <span className="text-success">{t("settings.langfuse.saved")}</span>}
          {error && (
            <span className="text-danger">{t("settings.langfuse.saveError")}{" "}
              <button type="button" onClick={() => void saveKeys()} className="underline">{t("settings.langfuse.retry")}</button>
            </span>
          )}
        </div>
      </div>
    </>
  );
}
