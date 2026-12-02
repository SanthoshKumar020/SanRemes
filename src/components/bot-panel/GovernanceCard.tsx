import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";

import { api, type Bot } from "@/state/store";
import { t } from "@/lib/i18n";
import {
  defaultScopeManifest,
  GOVERNANCE_CLASS_KEY,
  GOVERNANCE_TOOL_CLASSES,
  GOVERNANCE_VERDICTS,
  isMorePermissive,
  type GovernanceToolClass,
  type GovernanceVerdict,
  type ScopeManifest,
} from "@/lib/governance";
import { Card, ColRow, NoteRow, RowIcon, RowText, Segmented } from "./rows";

const VERDICT_KEY: Record<GovernanceVerdict, "governance.verdict.allow" | "governance.verdict.ask" | "governance.verdict.deny"> = {
  allow: "governance.verdict.allow",
  ask: "governance.verdict.ask",
  deny: "governance.verdict.deny",
};

/** The bot's governance scope: what each kind of tool may do without asking, the intent it is working under,
 * and the data labels on what it touches. A change that lets a class do more needs one explicit confirm. */
export function GovernanceCard({ bot }: { bot: Bot }) {
  const [saved, setSaved] = useState<ScopeManifest | null>(null);
  const [classes, setClasses] = useState<Record<GovernanceToolClass, GovernanceVerdict> | null>(null);
  const [intent, setIntent] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmWiden, setConfirmWiden] = useState(false);
  const [savedAt, setSavedAt] = useState(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    setConfirmWiden(false);
    setSavedAt(false);
    api<{ manifest: ScopeManifest }>(`/api/governance/scope?botId=${encodeURIComponent(bot.id)}`)
      .then(({ manifest }) => {
        if (!current) return;
        setSaved(manifest);
        setClasses(manifest.classes);
        setIntent(manifest.intent ?? "");
      })
      .catch(() => {
        if (!current) return;
        const fallback = defaultScopeManifest(bot.id);
        setSaved(null);
        setClasses(fallback.classes);
        setIntent("");
        setError(t("governance.loadFailed"));
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [bot.id]);

  const baseline = saved ?? defaultScopeManifest(bot.id);
  const dirty = classes !== null
    && (GOVERNANCE_TOOL_CLASSES.some((toolClass) => classes[toolClass] !== baseline.classes[toolClass])
      || intent !== (baseline.intent ?? ""));
  const widened = classes !== null
    ? GOVERNANCE_TOOL_CLASSES.filter((toolClass) => isMorePermissive(baseline.classes[toolClass], classes[toolClass]))
    : [];

  const save = async () => {
    if (!classes || saving) return;
    if (widened.length > 0 && !confirmWiden) {
      setConfirmWiden(true);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { manifest } = await api<{ manifest: ScopeManifest }>("/api/governance/scope", {
        method: "PUT",
        body: JSON.stringify({
          botId: bot.id,
          manifest: {
            ...(saved ?? defaultScopeManifest(bot.id)),
            botId: bot.id,
            version: 1,
            intent: intent.trim() || undefined,
            classes,
            updatedAt: new Date().toISOString(),
          } satisfies ScopeManifest,
        }),
      });
      setSaved(manifest);
      setClasses(manifest.classes);
      setIntent(manifest.intent ?? "");
      setConfirmWiden(false);
      setSavedAt(true);
    } catch {
      setError(t("governance.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card anchor="governance" label={t("governance.title")}>
      <ColRow data-panel-row="governance">
        <div className="flex items-center gap-2.5">
          <RowIcon icon={ShieldCheck} />
          <RowText title={t("governance.title")} hint={t("governance.line", { name: bot.name })} />
        </div>
        {loading && <NoteRow>{t("common.checking")}</NoteRow>}
        {error && !loading && <NoteRow tone="warn">{error}</NoteRow>}
        {!loading && classes && GOVERNANCE_TOOL_CLASSES.map((toolClass) => (
          <div key={toolClass} className="flex flex-col gap-1.5 pt-1">
            <span className="text-[13px] font-medium text-ink">{t(GOVERNANCE_CLASS_KEY[toolClass])}</span>
            <Segmented
              attr={`data-governance-class-${toolClass}`}
              label={t(GOVERNANCE_CLASS_KEY[toolClass])}
              value={classes[toolClass]}
              onChange={(verdict) => {
                setClasses({ ...classes, [toolClass]: verdict });
                setConfirmWiden(false);
                setSavedAt(false);
              }}
              options={GOVERNANCE_VERDICTS.map((verdict) => ({ value: verdict, label: t(VERDICT_KEY[verdict]) }))}
            />
          </div>
        ))}
        {!loading && classes && (
          <label className="flex flex-col gap-1 pt-1">
            <span className="text-[13px] font-medium text-ink">{t("governance.intent")}</span>
            <input
              value={intent}
              onChange={(event) => { setIntent(event.target.value); setSavedAt(false); }}
              placeholder={t("governance.intentPlaceholder")}
              aria-label={t("governance.intent")}
              className="h-8 rounded-lg border border-hairline bg-inset px-2.5 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent-border"
            />
            <span className="text-[12px] text-ink-tertiary">{t("governance.intentHint")}</span>
          </label>
        )}
        {!loading && saved?.labels && Object.keys(saved.labels).length > 0 && (
          <div className="flex flex-col gap-1 pt-1">
            <span className="text-[13px] font-medium text-ink">{t("governance.labels.title")}</span>
            {Object.entries(saved.labels).map(([path, level]) => (
              <div key={path} data-governance-label={path} className="flex min-w-0 items-baseline justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate font-mono text-[12px] text-ink">{path}</span>
                <span className="shrink-0 text-ink-secondary">{level}</span>
              </div>
            ))}
          </div>
        )}
        {!loading && saved?.labels && Object.keys(saved.labels).length === 0 && (
          <NoteRow>{t("governance.labels.none")}</NoteRow>
        )}
        {confirmWiden && widened.length > 0 && (
          <div role="alert" className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[13px] text-ink">
            <div className="font-medium">{t("governance.widen.title", { name: bot.name })}</div>
            <div className="mt-0.5 text-ink-secondary">
              {widened.map((toolClass) => t("governance.widen.change", {
                name: t(GOVERNANCE_CLASS_KEY[toolClass]),
                from: t(VERDICT_KEY[baseline.classes[toolClass]]),
                to: t(VERDICT_KEY[classes![toolClass]]),
              })).join("; ")}
            </div>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => void save()} disabled={saving} className="ui-button ui-button-sm ui-button-pill disabled:opacity-60">
                {saving ? t("settings.threads.saving") : t("governance.widen.confirm")}
              </button>
              <button type="button" onClick={() => setConfirmWiden(false)} className="ui-button ui-button-sm ui-button-pill">
                {t("governance.widen.cancel")}
              </button>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="min-w-0 flex-1 text-[13px] text-ink-secondary" role="status">
            {savedAt ? t("governance.saved") : ""}
          </span>
          <button
            type="button"
            data-panel-action="governance-save"
            disabled={!dirty || saving}
            onClick={() => void save()}
            className="ui-button ui-button-md ui-button-pill ui-button-primary disabled:opacity-50"
          >
            {saving ? t("settings.threads.saving") : t("common.save")}
          </button>
        </div>
      </ColRow>
    </Card>
  );
}
