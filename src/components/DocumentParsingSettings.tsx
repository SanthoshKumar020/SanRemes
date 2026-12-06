import { useRef, useState } from "react";

import { t } from "@/lib/i18n";
import { api, type ConfigStatus } from "@/state/store";
import { sameFields, useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { SettingRow, Switch } from "./SettingsPrimitives";

type DocumentParsing = NonNullable<ConfigStatus["documentParsing"]>;

const OCRIA_LICENSE_URL = "https://huggingface.co/llamaindex/OCRia-nano-1/blob/main/LICENSE";

/** Whole MB, or KB below one MB so a small download never reads as "0 MB". */
const size = (bytes: number) => bytes >= 1024 * 1024 ? `${Math.round(bytes / (1024 * 1024))} MB` : `${Math.ceil(bytes / 1024)} KB`;

/** Settings → AI & models: enhanced document parsing (LiteParse). Off by
 * default; the OCRia-nano-1 weights are a separate opt-in download with
 * licence acceptance, never bundled. Absent where the server has none. */
export function DocumentParsingSettings() {
  const state = useStoreSelector((s) => ({ config: s.config }), sameFields), dispatch = useStoreDispatch();
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);
  const current = state.config?.documentParsing;
  if (!current) return null;

  const save = async (enabled: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const config = await api<ConfigStatus>("/api/config", {
        method: "PUT",
        body: JSON.stringify({ documentParsing: { liteparse: enabled } }),
      });
      dispatch({ type: "configStatus", config });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.documentParsing.error"));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const pull = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const status = await api<DocumentParsing>("/api/document-parsing/models/pull", {
        method: "POST",
        body: JSON.stringify({ accepted: true }),
      });
      dispatch({ type: "configStatus", config: { ...state.config, documentParsing: status } as ConfigStatus });
      setNotice(t("settings.documentParsing.downloaded", { version: status.ocriaVersion ?? "" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.documentParsing.error"));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const remove = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const status = await api<DocumentParsing>("/api/document-parsing/models/remove", { method: "POST" });
      dispatch({ type: "configStatus", config: { ...state.config, documentParsing: status } as ConfigStatus });
      setNotice(t("settings.documentParsing.removed"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.documentParsing.error"));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return <>
    <SettingRow title={t("settings.documentParsing.title")} subtitle={t("settings.documentParsing.subtitle")}
      message={error ? <span role="alert" className="text-danger">{error}</span> : notice ? <span role="status" className="text-success">{notice}</span> : saving ? <span role="status" className="sr-only">{t("settings.threads.saving")}</span> : undefined}>
      <Switch id="document-parsing-enabled" checked={current.enabled} disabled={saving || busy} aria-label={t("settings.documentParsing.enable")} title={t("settings.documentParsing.help")}
        onClick={() => void save(!current.enabled)} />
    </SettingRow>
    {current.enabled && (
      <SettingRow title={t("settings.documentParsing.ocriaTitle")}
        subtitle={<>
          <span className="block">{t("settings.documentParsing.licence")}</span>
          <a className="block underline" href={OCRIA_LICENSE_URL} target="_blank" rel="noreferrer">{t("settings.documentParsing.licenceLink")}</a>
          <span className="block">{current.ocriaInstalled
            ? t("settings.documentParsing.installed", { version: current.ocriaVersion ?? "", size: current.ocriaSizeBytes !== undefined ? size(current.ocriaSizeBytes) : "" })
            : t("settings.documentParsing.notInstalled")}</span>
        </>}>
        {current.ocriaInstalled
          ? <button type="button" onClick={() => void remove()} disabled={busy} className="ui-button">{busy ? t("settings.documentParsing.removing") : t("settings.documentParsing.remove")}</button>
          : <button type="button" onClick={() => void pull()} disabled={busy} className="ui-button">{busy ? t("settings.documentParsing.downloading") : t("settings.documentParsing.download")}</button>}
      </SettingRow>
    )}
  </>;
}
