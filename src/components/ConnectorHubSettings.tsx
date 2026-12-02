import { useRef, useState } from "react";
import { api, type ConfigStatus } from "@/state/store";
import { t } from "@/lib/i18n";
import { SETTINGS_INPUT, SettingRow, SettingsField, SettingsRows, Switch } from "./SettingsPrimitives";
import { sameFields, useStoreDispatch, useStoreSelector } from "@/state/store-select";

interface ConnectorHubTestResult {
  ok: boolean;
  installed?: boolean;
  version?: string;
  tokenConfigured?: boolean;
  tools?: number;
  apps?: string[] | null;
  code?: string;
  error?: string;
}

/** Settings → AI & models → Connector Hub: the person's own installed connector, one shared entry, off by default.
 * The endpoint and switch save at once; the token goes to the Vault and only its pointer is stored. */
export function ConnectorHubSettings() {
  const state = useStoreSelector((s) => ({ config: s.config }), sameFields), dispatch = useStoreDispatch();
  const [endpointDraft, setEndpointDraft] = useState<string | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const [testResult, setTestResult] = useState<ConnectorHubTestResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const hub = state.config?.connectorHub;
  const endpoint = endpointDraft ?? hub?.endpoint ?? "";
  const refresh = async () => {
    const config = await api<ConfigStatus>("/api/config");
    dispatch({ type: "configStatus", config });
  };
  const run = async (work: () => Promise<unknown>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      await work();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.connectorHub.error"));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const saveEndpoint = () => void run(async () => {
    await api("/api/connector-hub", { method: "PATCH", body: JSON.stringify({ endpoint: endpoint.trim() }) });
    setEndpointDraft(null);
  });
  const saveToken = () => void run(async () => {
    await api("/api/connector-hub/token", { method: "POST", body: JSON.stringify({ token: tokenDraft }) });
    setTokenDraft("");
  });
  const disconnect = () => void run(async () => {
    await api("/api/connector-hub/token", { method: "DELETE" });
    setTestResult(null);
  });
  const toggle = (enabled: boolean) => void run(async () =>
    api("/api/connector-hub", { method: "PATCH", body: JSON.stringify({ enabled }) }));
  const test = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      setTestResult(await api<ConnectorHubTestResult>("/api/connector-hub/test", { method: "POST" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("settings.connectorHub.error"));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const testLine = testResult
    ? testResult.ok
      ? testResult.tokenConfigured
        ? testResult.apps
          ? t("settings.connectorHub.testOk", { apps: testResult.apps.length, tools: testResult.tools ?? 0 })
          : t("settings.connectorHub.testOkNoApps", { tools: testResult.tools ?? 0 })
        : t("settings.connectorHub.testNoToken")
      : testResult.error ?? t("settings.connectorHub.error")
    : undefined;
  const status = error ? <span role="alert" className="text-danger">{error}</span>
    : saving ? <span role="status">{t("settings.threads.saving")}</span> : undefined;
  return (
    <SettingsRows>
      <SettingRow title={t("settings.connectorHub.statusTitle")}
        subtitle={hub?.available
          ? hub.version ? t("settings.connectorHub.installed", { version: hub.version }) : t("settings.connectorHub.installedNoVersion")
          : t("settings.connectorHub.notInstalled")}>{null}</SettingRow>
      <SettingRow title={t("settings.connectorHub.endpointTitle")} subtitle={t("settings.connectorHub.endpointHint")}>
        <SettingsField label={t("settings.connectorHub.endpointTitle")}>
          <input
            className={SETTINGS_INPUT}
            value={endpoint}
            disabled={saving}
            aria-label={t("settings.connectorHub.endpointTitle")}
            onChange={(event) => setEndpointDraft(event.target.value)}
          />
        </SettingsField>
        <button type="button" className="ui-button ui-button-md rounded-full" disabled={saving || !endpoint.trim() || endpoint.trim() === hub?.endpoint} onClick={saveEndpoint}>
          {t("settings.connectorHub.saveEndpoint")}
        </button>
      </SettingRow>
      <SettingRow title={t("settings.connectorHub.tokenTitle")} subtitle={hub?.tokenConfigured ? t("settings.connectorHub.tokenSaved") : t("settings.connectorHub.tokenHint")}>
        {hub?.tokenConfigured ? (
          <button type="button" className="ui-button ui-button-md rounded-full" disabled={saving} onClick={disconnect}>
            {t("settings.connectorHub.disconnect")}
          </button>
        ) : (
          <>
            <SettingsField label={t("settings.connectorHub.tokenTitle")}>
              <input
                className={SETTINGS_INPUT}
                type="password"
                value={tokenDraft}
                disabled={saving}
                autoComplete="off"
                aria-label={t("settings.connectorHub.tokenTitle")}
                onChange={(event) => setTokenDraft(event.target.value)}
              />
            </SettingsField>
            <button type="button" className="ui-button ui-button-md rounded-full" disabled={saving || !tokenDraft.trim()} onClick={saveToken}>
              {t("settings.connectorHub.saveToken")}
            </button>
          </>
        )}
      </SettingRow>
      <SettingRow title={t("settings.connectorHub.enableTitle")} subtitle={t("settings.connectorHub.enableHint")}>
        <Switch
          checked={hub?.enabled === true}
          aria-label={t("settings.connectorHub.enableTitle")}
          disabled={!hub?.tokenConfigured || saving}
          onClick={() => toggle(!(hub?.enabled === true))}
          className="disabled:cursor-not-allowed"
        />
      </SettingRow>
      <SettingRow title={t("settings.connectorHub.test")} subtitle={testLine}>
        <button type="button" className="ui-button ui-button-md rounded-full" disabled={saving || !hub?.available} onClick={() => void test()}>
          {t("settings.connectorHub.test")}
        </button>
      </SettingRow>
      <SettingRow title={t("settings.connectorHub.perBotTitle")} subtitle={t("settings.connectorHub.perBot")} message={status}>{null}</SettingRow>
    </SettingsRows>
  );
}
