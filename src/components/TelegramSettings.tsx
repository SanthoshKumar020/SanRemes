import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/state/api";
import { t } from "@/lib/i18n";
import { copyText } from "@/lib/copy-text";
import { SETTINGS_INPUT, SettingRow, SettingsField, SettingsGroup, SettingsRows, SettingsTag, Switch } from "./SettingsPrimitives";

export interface TelegramStatus {
  enabled: boolean;
  tokenConfigured: boolean;
  botUsername: string | null;
  linked: boolean;
  linkedUsername: string | null;
  notifyOnNeedsYou: boolean;
  notifyOnMilestone: boolean;
}

export interface TelegramPair {
  pairId: string;
  deepLink: string;
  expiresAt: string;
  status: string;
}

type PairSource = "relay" | "own";
type Phase = "loading" | "relay-error" | "ready";

const COMMANDS: readonly (readonly [string, Parameters<typeof t>[0]])[] = [
  ["/help", "settings.telegram.commandHelp"],
  ["/status", "settings.telegram.commandStatus"],
  ["/companies", "settings.telegram.commandCompanies"],
  ["/needs", "settings.telegram.commandNeeds"],
  ["/ask", "settings.telegram.commandAsk"],
  ["/pause", "settings.telegram.commandPause"],
  ["/resume", "settings.telegram.commandResume"],
  ["/unlink", "settings.telegram.commandUnlink"],
];

/** The pair endpoints answer the pair itself, or wrap it as `{ pair }`; no pair is `null` either way. */
export function normalizePair(answer: unknown): TelegramPair | null {
  const pair = (answer as { pair?: unknown } | null)?.pair ?? answer;
  if (!pair || typeof pair !== "object") return null;
  const { pairId, deepLink, expiresAt, status } = pair as Partial<TelegramPair>;
  if (!deepLink) return null;
  return { pairId: pairId ?? "", deepLink, expiresAt: expiresAt ?? "", status: status ?? "waiting" };
}

/** What a person types if the link won't open: the deep link's start code, else the pair id. */
export function pairCode(pair: TelegramPair): string {
  try {
    return new URL(pair.deepLink).searchParams.get("start") ?? pair.pairId;
  } catch {
    return pair.pairId;
  }
}

export function pairExpired(pair: TelegramPair, now: number): boolean {
  if (pair.status === "expired" || pair.status === "cancelled") return true;
  const at = Date.parse(pair.expiresAt);
  return Number.isFinite(at) && at <= now;
}

export type TelegramView = "loading" | "relay-error" | "enable" | "pair" | "pair-expired" | "linked";

export function telegramView(phase: Phase, status: TelegramStatus | null, pair: TelegramPair | null, now: number): TelegramView {
  if (phase === "loading") return "loading";
  if (phase === "relay-error" || !status) return "relay-error";
  if (status.linked) return "linked";
  if (pair) return pairExpired(pair, now) ? "pair-expired" : "pair";
  return "enable";
}

const messageOf = (cause: unknown, fallback: Parameters<typeof t>[0]) =>
  cause instanceof Error && cause.message ? cause.message : t(fallback);

/** Settings → Connected apps → Telegram: scan-only through the hosted relay. The own-bot token form lives
 * behind Advanced; a saved token is write-only here, as everywhere in Settings. */
export function TelegramSettings() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [pair, setPair] = useState<TelegramPair | null>(null);
  const [pairSource, setPairSource] = useState<PairSource>("relay");
  const [cancelled, setCancelled] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [tokenDraft, setTokenDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [now, setNow] = useState(() => Date.now());
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    setPhase("loading");
    setError("");
    try {
      setStatus(await api<TelegramStatus>("/api/telegram/status"));
      setPhase("ready");
    } catch {
      setPhase("relay-error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const view = telegramView(phase, status, pair, now);

  // While the QR waits: ask the pair and the status every two seconds, so linking lands here by itself.
  useEffect(() => {
    if (view !== "pair") return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      void (async () => {
        try {
          const [nextPair, nextStatus] = await Promise.all([
            api("/api/telegram/pair").then(normalizePair),
            api<TelegramStatus>("/api/telegram/status"),
          ]);
          setStatus(nextStatus);
          if (nextStatus.linked) { setPair(null); return; }
          if (nextPair) setPair(nextPair);
        } catch { /* a missed poll retries on the next tick; expiry still shows from the clock */ }
      })();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [view]);

  const run = async (work: () => Promise<void>, fallback: Parameters<typeof t>[0]): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      return true;
    } catch (cause) {
      setError(messageOf(cause, fallback));
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const startPair = (source: PairSource) => run(async () => {
    const answer = source === "relay"
      ? await api("/api/telegram/enable", { method: "POST" })
      : await api("/api/telegram/pair", { method: "POST" });
    const next = normalizePair(answer);
    if (!next) throw new Error(t("settings.telegram.pairError"));
    setPairSource(source);
    setCancelled(false);
    setNow(Date.now());
    setPair(next);
  }, source === "relay" ? "settings.telegram.relayNotSetUp" : "settings.telegram.pairError");

  const enable = () => void startPair("relay").then((ok) => {
    // A relay that isn't there is its own state, not a form error: Retry and Advanced are the way out.
    if (!ok) { setError(""); setPhase("relay-error"); }
  });

  const saveToken = () => void run(async () => {
    await api("/api/telegram/token", { method: "POST", body: JSON.stringify({ token: tokenDraft.trim() }) });
    setTokenDraft("");
    setStatus(await api<TelegramStatus>("/api/telegram/status"));
    setPhase("ready");
    const next = normalizePair(await api("/api/telegram/pair", { method: "POST" }));
    if (next) { setPairSource("own"); setCancelled(false); setNow(Date.now()); setPair(next); }
  }, "settings.telegram.saveError");

  const cancelPair = () => void run(async () => {
    await api("/api/telegram/pair", { method: "DELETE" });
    setPair(null);
    setCancelled(true);
  }, "settings.telegram.actionError");

  const toggleNotify = (key: "notifyOnNeedsYou" | "notifyOnMilestone", value: boolean) => {
    if (!status) return;
    const before = status;
    setStatus({ ...status, [key]: value });
    void run(async () => {
      try {
        await api("/api/telegram/settings", { method: "PATCH", body: JSON.stringify({ [key]: value }) });
      } catch (cause) {
        setStatus(before);
        throw cause;
      }
    }, "settings.telegram.actionError");
  };

  const unlink = () => void run(async () => {
    await api("/api/telegram/unlink", { method: "POST" });
    setPair(null);
    setStatus(await api<TelegramStatus>("/api/telegram/status"));
  }, "settings.telegram.actionError");

  const removeToken = () => void run(async () => {
    await api("/api/telegram/token", { method: "DELETE" });
    setPair(null);
    setStatus(await api<TelegramStatus>("/api/telegram/status"));
  }, "settings.telegram.actionError");

  const copyLink = async () => {
    if (!pair) return;
    setCopyState((await copyText(pair.deepLink)) === "copied" ? "copied" : "failed");
  };

  const errorLine = error ? <p role="alert" className="text-[13px] leading-[18px] text-danger">{error}</p> : null;
  const busyLine = busy ? <span role="status" className="text-[13px] leading-[18px] text-ink-secondary">{t("settings.telegram.working")}</span> : null;

  const tokenForm = (
    <div className="flex flex-col gap-3 px-4 py-3" data-telegram-advanced="">
      <p className="text-[13px] leading-[18px] text-ink-secondary">{t("settings.telegram.tokenHint")}{" "}
        <a className="text-accent-text hover:underline" href="https://t.me/BotFather" target="_blank" rel="noreferrer">{t("settings.telegram.botFather")}</a>
      </p>
      <SettingsField label={t("settings.telegram.tokenTitle")}>
        <input className={SETTINGS_INPUT} type="password" autoComplete="off" spellCheck={false} dir="ltr"
          value={tokenDraft} disabled={busy} placeholder={t("settings.telegram.tokenPlaceholder")}
          aria-label={t("settings.telegram.tokenTitle")}
          onChange={(event) => setTokenDraft(event.target.value)} />
      </SettingsField>
      {errorLine}
      <div className="flex items-center gap-2">
        <button type="button" className="ui-button ui-button-md ui-button-primary rounded-full" disabled={busy || !tokenDraft.trim()} onClick={saveToken}>
          {busy ? t("settings.telegram.saving") : error ? t("settings.telegram.retry") : t("settings.telegram.saveEnable")}
        </button>
        {busyLine}
      </div>
    </div>
  );

  const advancedToggle = (
    <SettingRow title={t("settings.telegram.advanced")} subtitle={t("settings.telegram.advancedLine")}>
      <Switch checked={advanced} aria-label={t("settings.telegram.advanced")} onClick={() => setAdvanced(!advanced)} />
    </SettingRow>
  );

  let body: React.ReactNode;
  if (view === "loading") {
    body = <div className="px-4 py-3" role="status"><p className="text-[13px] leading-[18px] text-ink-secondary">{t("settings.telegram.loading")}</p></div>;
  } else if (view === "relay-error") {
    body = <>
      <SettingRow title={t("settings.telegram.relayNotSetUp")} subtitle={t("settings.telegram.relayNotSetUpLine")}>
        <button type="button" className="ui-button ui-button-md ui-button-primary rounded-full" disabled={busy}
          onClick={() => { setAdvanced(false); void load(); }}>{t("settings.telegram.retry")}</button>
      </SettingRow>
      {advancedToggle}
      {advanced && tokenForm}
    </>;
  } else if (view === "linked" && status) {
    body = <>
      <SettingRow title={status.linkedUsername ? t("settings.telegram.linkedTo", { username: status.linkedUsername }) : t("settings.telegram.title")}
        subtitle={t("settings.telegram.linkedLine")}>{null}</SettingRow>
      <SettingRow title={t("settings.telegram.notifyNeedsYou")} subtitle={t("settings.telegram.notifyNeedsYouLine")}>
        <Switch checked={status.notifyOnNeedsYou} aria-label={t("settings.telegram.notifyNeedsYou")} disabled={busy}
          onClick={() => toggleNotify("notifyOnNeedsYou", !status.notifyOnNeedsYou)} />
      </SettingRow>
      <SettingRow title={t("settings.telegram.notifyMilestone")} subtitle={t("settings.telegram.notifyMilestoneLine")}>
        <Switch checked={status.notifyOnMilestone} aria-label={t("settings.telegram.notifyMilestone")} disabled={busy}
          onClick={() => toggleNotify("notifyOnMilestone", !status.notifyOnMilestone)} />
      </SettingRow>
      <div className="flex flex-col gap-2 px-4 py-3">
        <h4 className="text-[13px] font-medium leading-[18px] text-ink">{t("settings.telegram.commandsTitle")}</h4>
        <dl className="flex flex-col gap-1">
          {COMMANDS.map(([command, key]) => (
            <div key={command} className="flex items-baseline gap-3">
              <dt className="w-24 shrink-0 font-mono text-[12px] leading-4 text-ink" dir="ltr">{command}</dt>
              <dd className="text-[13px] leading-[18px] text-ink-secondary">{t(key)}</dd>
            </div>
          ))}
        </dl>
        {errorLine}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="ui-button ui-button-md rounded-full" disabled={busy} onClick={unlink}>{t("settings.telegram.unlink")}</button>
          {status.tokenConfigured && (
            <button type="button" className="ui-button ui-button-md rounded-full !text-danger" disabled={busy} onClick={removeToken}>{t("settings.telegram.removeToken")}</button>
          )}
          {busyLine}
        </div>
      </div>
    </>;
  } else if ((view === "pair" || view === "pair-expired") && pair) {
    const expired = view === "pair-expired";
    body = <div className="flex flex-col gap-3 px-4 py-3" data-telegram-pair="">
      <h4 className="text-[13px] font-medium leading-[18px] text-ink">{t("settings.telegram.pairTitle")}</h4>
      <div className="flex flex-wrap items-start gap-4">
        <div className="rounded-xl bg-white p-3" aria-hidden={expired || undefined}>
          <QRCodeSVG value={pair.deepLink} size={176} title={t("settings.telegram.pairTitle")} />
        </div>
        <ol className="flex min-w-[min(100%,16rem)] flex-1 list-decimal flex-col gap-1 ps-5 text-[13px] leading-[18px] text-ink-secondary">
          <li>{t("settings.telegram.pairStep1")}</li>
          <li>{t("settings.telegram.pairStep2")}</li>
          <li>{t("settings.telegram.pairStep3")}</li>
          <li>{t("settings.telegram.pairStep4")}</li>
        </ol>
      </div>
      <SettingsField label={t("settings.telegram.pairLink")}>
        <div className="flex items-center gap-2">
          <input className={SETTINGS_INPUT} readOnly dir="ltr" value={pair.deepLink} aria-label={t("settings.telegram.pairLink")}
            onFocus={(event) => event.target.select()} />
          <button type="button" className="ui-button ui-button-md shrink-0 rounded-full" onClick={() => void copyLink()}>
            {copyState === "copied" ? t("settings.telegram.copied") : t("settings.telegram.copy")}
          </button>
        </div>
      </SettingsField>
      {copyState === "failed" && <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("settings.telegram.copyFailed")}</p>}
      <p className="text-[13px] leading-[18px] text-ink-secondary">
        {t("settings.telegram.pairCode")}: <span className="font-mono text-ink" dir="ltr">{pairCode(pair)}</span>
      </p>
      {expired
        ? <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("settings.telegram.pairExpired")}</p>
        : <p role="status" className="text-[13px] leading-[18px] text-ink-secondary">{t("settings.telegram.pairWaiting")}</p>}
      {errorLine}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="ui-button ui-button-md ui-button-primary rounded-full" disabled={busy}
          onClick={() => void startPair(pairSource)}>{t("settings.telegram.refreshQr")}</button>
        <button type="button" className="ui-button ui-button-md rounded-full" disabled={busy} onClick={cancelPair}>{t("settings.telegram.cancel")}</button>
        {status?.tokenConfigured && (
          <button type="button" className="ui-button ui-button-md rounded-full !text-danger" disabled={busy} onClick={removeToken}>{t("settings.telegram.removeToken")}</button>
        )}
        {busyLine}
      </div>
    </div>;
  } else {
    body = <>
      <SettingRow title={t("settings.telegram.enable")} subtitle={cancelled ? t("settings.telegram.pairCancelled") : t("settings.telegram.enableLine")}>
        <button type="button" className="ui-button ui-button-md ui-button-primary rounded-full" disabled={busy} onClick={enable}>
          {busy ? t("settings.telegram.enabling") : cancelled ? t("settings.telegram.pairStart") : t("settings.telegram.enable")}
        </button>
      </SettingRow>
      {errorLine && <div className="px-4 pb-3">{errorLine}</div>}
      {advancedToggle}
      {advanced && tokenForm}
    </>;
  }

  return (
    <SettingsGroup label={t("settings.telegram.title")} description={t("settings.telegram.line")} block="telegram" actions={<SettingsTag>{t("settings.experimental.tag")}</SettingsTag>}>
      <SettingsRows>{body}</SettingsRows>
    </SettingsGroup>
  );
}
