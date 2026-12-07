import { useContext, useEffect, useState } from "react";
import { api, useStore, type ConfigStatus } from "@/state/store";
import { t } from "@/lib/i18n";
import { voiceStudioChosen } from "@/lib/speech";
import { Select } from "./Select";
import { SettingRow, SettingsLook, Switch } from "./SettingsPrimitives";

type Status = { state: "checking" | "ok" | "down"; models: string[]; error?: string };

/** "Hear me with VoiceStudio": dictation and Take turns go to the VoiceStudio the person runs on this computer
 * instead of this computer's own speech recognition or a cloud key. Off by default: VoiceStudio is a separate,
 * heavy app that needs a capable machine, and it only hears while this computer is the SanRemes home. */
export function VoiceStudioSetting() {
  const { state, dispatch } = useStore();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<Status>({ state: "checking", models: [] });
  const settings = useContext(SettingsLook);
  const on = voiceStudioChosen(state.config);
  const baseUrl = state.config?.tts?.voiceStudioBaseUrl ?? "";
  const model = state.config?.tts?.voiceStudioModel ?? "";

  useEffect(() => { setAddress(baseUrl); }, [baseUrl]);

  useEffect(() => {
    if (!on) return;
    let live = true;
    setStatus({ state: "checking", models: [] });
    // Only while it is the chosen way of hearing: the Keys page counts its own calls, and a status check while
    // VoiceStudio is off would be a call that buys nothing. Awaited, not `.then` on the call: a caller that
    // answers nothing must read as "not answering", not crash the page.
    (async () => {
      try {
        const r = (await api("/api/tts/voicestudio/status")) as { reachable?: boolean; models?: string[]; error?: string } | undefined;
        if (!live) return;
        setStatus(r?.reachable ? { state: "ok", models: r.models ?? [] } : { state: "down", models: [], error: r?.error });
      } catch {
        if (live) setStatus({ state: "down", models: [], error: t("voice.voiceStudio.unreachable") });
      }
    })();
    return () => { live = false; };
  }, [on]);

  const save = async (tts: { hearWith?: "device" | "voicestudio"; voiceStudioBaseUrl?: string; voiceStudioModel?: string }) => {
    setSaving(true);
    setError(null);
    try {
      const next = (await api("/api/config", { method: "PUT", body: JSON.stringify({ tts }) })) as ConfigStatus;
      dispatch({ type: "configStatus", config: next });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSaving(false);
    }
  };
  const saveAddress = () => {
    const next = address.trim();
    if (!next) return save({ voiceStudioBaseUrl: "" });
    if (!/^http:\/\/(localhost|127(?:\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(next)) {
      setError(t("voice.voiceStudio.addressError"));
      return;
    }
    save({ voiceStudioBaseUrl: next });
  };
  const toggle = <Switch checked={on} disabled={saving} aria-label={t("voice.voiceStudio")} onClick={() => save({ hearWith: on ? "device" : "voicestudio" })} />;
  const statusLine = status.state === "checking"
    ? t("voice.voiceStudio.checking")
    : status.state === "ok"
      ? t("voice.voiceStudio.running", { count: status.models.length })
      : (status.error ?? t("voice.voiceStudio.unreachable"));
  const alert = error ? <span role="alert" className="text-danger">{error}</span> : undefined;
  const body = (
    <>
      <div className="text-[12px] leading-4 text-ink-secondary">{statusLine}</div>
      {on && (
        <div className="mt-2 flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-ink-secondary">
            {t("voice.voiceStudio.address")}
            <span className="flex gap-2">
              <input
                type="url"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && saveAddress()}
                placeholder="http://127.0.0.1:3900"
                aria-label={t("voice.voiceStudio.address")}
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none"
              />
              <button
                type="button"
                onClick={saveAddress}
                disabled={saving}
                className="shrink-0 rounded-lg bg-control px-3 py-2 text-[13px] text-ink hover:bg-raised-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("common.save")}
              </button>
            </span>
          </label>
          {status.models.length > 0 && (
            <label className="flex flex-col gap-1 text-[12px] text-ink-secondary">
              {t("voice.voiceStudio.model")}
              <Select size="sm" aria-label={t("voice.voiceStudio.model")} value={model} disabled={saving}
                onChange={(event) => save({ voiceStudioModel: event.target.value })}>
                <option value="">{t("voice.voiceStudio.modelDefault")}</option>
                {status.models.map((id) => <option key={id} value={id}>{id}</option>)}
              </Select>
            </label>
          )}
        </div>
      )}
    </>
  );
  if (settings) {
    return (
      <div data-voice-studio className="contents">
        <SettingRow title={t("voice.voiceStudio")} subtitle={t("voice.voiceStudio.help")} leading={<span aria-hidden="true" />} message={alert}>
          {toggle}
        </SettingRow>
        <SettingRow title={t("voice.voiceStudio.status")} subtitle={statusLine} leading={<span aria-hidden="true" />}>
          <span className="text-[12px] text-ink-secondary">{status.state === "ok" ? t("voice.voiceStudio.on") : t("voice.voiceStudio.off")}</span>
        </SettingRow>
        {on && (
          <SettingRow title={t("voice.voiceStudio.address")} subtitle={t("voice.voiceStudio.addressHelp")} leading={<span aria-hidden="true" />}>
            <span className="flex gap-2">
              <input
                type="url"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && saveAddress()}
                placeholder="http://127.0.0.1:3900"
                aria-label={t("voice.voiceStudio.address")}
                autoComplete="off"
                spellCheck={false}
                className="w-full max-w-[240px] rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none"
              />
              <button
                type="button"
                onClick={saveAddress}
                disabled={saving}
                className="shrink-0 rounded-lg bg-control px-3 py-2 text-[13px] text-ink hover:bg-raised-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("common.save")}
              </button>
            </span>
          </SettingRow>
        )}
        {on && status.models.length > 0 && (
          <SettingRow title={t("voice.voiceStudio.model")} subtitle={t("voice.voiceStudio.modelHelp")} leading={<span aria-hidden="true" />}>
            <Select size="sm" aria-label={t("voice.voiceStudio.model")} value={model} disabled={saving}
              onChange={(event) => save({ voiceStudioModel: event.target.value })}>
              <option value="">{t("voice.voiceStudio.modelDefault")}</option>
              {status.models.map((id) => <option key={id} value={id}>{id}</option>)}
            </Select>
          </SettingRow>
        )}
      </div>
    );
  }
  return (
    <div data-voice-studio className="flex flex-col">
      <div className="flex items-center justify-between gap-4 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-[14px] font-medium leading-5 text-ink">{t("voice.voiceStudio")}</div>
          <div className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{t("voice.voiceStudio.help")}</div>
          {error && <div role="alert" className="mt-1 text-[12px] text-danger">{error}</div>}
        </div>
        {toggle}
      </div>
      <div className="px-3 pb-2.5">{body}</div>
    </div>
  );
}
