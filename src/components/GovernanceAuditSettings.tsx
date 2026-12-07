import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldCheck, TriangleAlert } from "lucide-react";

import { api } from "@/state/store";
import { decisionBucket, type AuditVerifyResult, type DecisionBucket, type GovernanceDecisionRow } from "@/lib/governance";
import { cn } from "@/lib/cn";
import { intlLocale, t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { Select } from "./Select";
import { SettingRow, SettingsEmptyRow, SettingsFormFoot, SettingsGroup, SettingsRows } from "./SettingsPrimitives";

const BUCKETS: readonly DecisionBucket[] = ["allowed", "denied", "asked"];

const BUCKET_KEY: Record<DecisionBucket, LocaleKey> = {
  allowed: "governance.audit.decision.allowed",
  denied: "governance.audit.decision.denied",
  asked: "governance.audit.decision.asked",
};

function tokenLine(row: GovernanceDecisionRow): string | undefined {
  const parts: string[] = [];
  if (row.model || row.provider) parts.push([row.model, row.provider].filter(Boolean).join(" · "));
  if (row.promptTokens !== undefined || row.completionTokens !== undefined) {
    parts.push(t("governance.audit.tokens", {
      prompt: String(row.promptTokens ?? 0),
      completion: String(row.completionTokens ?? 0),
    }));
  }
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function GovernanceAuditRow({ row }: { row: GovernanceDecisionRow }) {
  const bucket = decisionBucket(row.decision);
  const tokens = tokenLine(row);
  return (
    <li className="border-b border-hairline/20 py-2 text-[13px]" data-audit-entry={row.decision}>
      <div className="grid grid-cols-[auto_1fr] items-start gap-x-3">
        <time className="whitespace-nowrap tabular-nums text-ink-secondary" dateTime={row.at}>
          {new Date(row.at).toLocaleString(intlLocale())}
        </time>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-ink">{row.botName ?? row.botId ?? t("governance.audit.unknownBot")}</span>
            {row.tool && <span className="min-w-0 break-words font-mono text-[12px] text-ink-secondary">{row.tool}</span>}
            <span className={cn(
              "shrink-0",
              bucket === "allowed" ? "text-success" : bucket === "denied" ? "text-danger" : "text-ink-secondary",
            )}>
              {bucket ? t(BUCKET_KEY[bucket]) : row.decision}
            </span>
          </div>
          {row.summary && <div className="mt-0.5 break-words text-ink">{row.summary}</div>}
          {row.intent && <div className="mt-0.5 break-words text-ink-secondary">{t("governance.audit.intent", { intent: row.intent })}</div>}
          {tokens && <div className="mt-0.5 break-words text-[12px] text-ink-secondary">{tokens}</div>}
          {row.rule && <div className="mt-0.5 break-words font-mono text-[12px] text-ink-tertiary">{row.rule}</div>}
        </div>
      </div>
    </li>
  );
}

/** Settings → Privacy & data → Governance audit: every decision the gate made, filterable by bot, outcome and
 * tool, with the model, tokens and session intent behind each turn, and the hash chain's health on top. */
export function GovernanceAuditSettings() {
  const [rows, setRows] = useState<GovernanceDecisionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [verify, setVerify] = useState<AuditVerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [botFilter, setBotFilter] = useState("");
  const [decisionFilter, setDecisionFilter] = useState<"" | DecisionBucket>("");
  const [toolFilter, setToolFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const body = await api<{ decisions: GovernanceDecisionRow[]; total: number }>("/api/decisions?limit=200");
      setRows(body.decisions);
      setTotal(body.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let current = true;
    void load();
    api<AuditVerifyResult>("/api/governance/audit-verify")
      .then((result) => { if (current) setVerify(result); })
      .catch(() => { if (current) setVerifyError(true); });
    return () => { current = false; };
  }, [load]);

  const bots = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of rows) seen.set(row.botId ?? row.botName ?? "", row.botName ?? row.botId ?? "");
    return [...seen.entries()].map(([id, name]) => ({ id, name })).filter((bot) => bot.id);
  }, [rows]);

  const shown = rows.filter((row) =>
    (botFilter === "" || (row.botId ?? row.botName ?? "") === botFilter)
    && (decisionFilter === "" || decisionBucket(row.decision) === decisionFilter)
    && (toolFilter === "" || (row.tool ?? "").toLowerCase().includes(toolFilter.toLowerCase())));

  return (
    <SettingsGroup label={t("settings.section.governanceAudit")} block="governance-audit"
      description={t("governance.audit.line")}
      actions={<a href="/api/decisions.csv" download className="ui-button ui-button-md rounded-full">{t("governance.audit.export")}</a>}>
      <SettingsRows>
        <SettingRow title={t("governance.audit.chain")}>
          {verify ? (
            <span role="status" className={cn("flex items-center gap-1.5", verify.verified ? "text-success" : "text-danger")}>
              {verify.verified
                ? <><ShieldCheck size={14} aria-hidden="true" />{t("governance.audit.verifyOk", { count: String(verify.entriesChecked) })}</>
                : <><TriangleAlert size={14} aria-hidden="true" />{t("governance.audit.verifyBad", { index: String(verify.firstBadIndex ?? 0) })}</>}
            </span>
          ) : verifyError ? (
            <span role="alert" className="text-warning">{t("governance.audit.verifyFailed")}</span>
          ) : (
            <span role="status">{t("common.checking")}</span>
          )}
        </SettingRow>
        <SettingRow title={t("governance.audit.bot")}>
          <Select value={botFilter} onChange={(event) => setBotFilter(event.target.value)} aria-label={t("governance.audit.bot")}>
            <option value="">{t("governance.audit.all")}</option>
            {bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
          </Select>
        </SettingRow>
        <SettingRow title={t("governance.audit.decision")}>
          <Select value={decisionFilter} onChange={(event) => setDecisionFilter(event.target.value as "" | DecisionBucket)} aria-label={t("governance.audit.decision")}>
            <option value="">{t("governance.audit.all")}</option>
            {BUCKETS.map((bucket) => <option key={bucket} value={bucket}>{t(BUCKET_KEY[bucket])}</option>)}
          </Select>
        </SettingRow>
        <SettingRow title={t("governance.audit.tool")}>
          <input value={toolFilter} onChange={(event) => setToolFilter(event.target.value)} placeholder={t("governance.audit.toolPlaceholder")}
            aria-label={t("governance.audit.tool")} className="rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none [color-scheme:dark]" />
        </SettingRow>
        <SettingsFormFoot status={error ? <span role="alert" className="text-danger">{t("governance.audit.loadFailed", { message: error })}</span>
          : total > rows.length ? t("governance.audit.more", { shown: String(rows.length), total: String(total) }) : undefined}>
          <button type="button" onClick={() => void load()} disabled={loading} className="settings-quiet cursor-pointer">
            {loading ? t("common.checking") : t("activity.refresh")}
          </button>
        </SettingsFormFoot>
      </SettingsRows>
      <SettingsRows>
        {!error && shown.length === 0 && !loading && <SettingsEmptyRow>{t("governance.audit.empty")}</SettingsEmptyRow>}
        {shown.length > 0 && <ul className="flex flex-col px-4 py-1">{shown.map((row, index) => (
          <GovernanceAuditRow key={`${row.at}-${row.requestId ?? index}`} row={row} />
        ))}</ul>}
      </SettingsRows>
    </SettingsGroup>
  );
}
