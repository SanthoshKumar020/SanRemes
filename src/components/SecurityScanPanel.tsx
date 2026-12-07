import { useState } from "react";
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { dismissSecurityScan, fetchSecurityScanReport, runSecurityScan, setSecurityScanMode } from "@/lib/security-scan";
import { securityScanSourceKey, SECURITY_SCAN_MODES, type SecurityScanMode, type SecurityScanReport, type SecurityScanSeverity } from "../../shared/security-scan";

const SEVERITY_CLS: Record<SecurityScanSeverity, string> = {
  critical: "bg-danger/15 text-danger",
  high: "bg-danger/10 text-danger",
  medium: "bg-warning/10 text-warning",
  low: "bg-raised text-ink-secondary",
};

/** The worst-severity pill a server card shows when the scanner flagged it. */
export function SecurityScanSeverityBadge({ severity }: { severity: SecurityScanSeverity }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px]", SEVERITY_CLS[severity])}>{t(`security-scan.severity.${severity}`)}</span>;
}

/** The scanner's report on the Connectors page: every flagged server and skill, what fired, and the exact tool or line.
 * A scan of everything runs in the background, so the panel polls until the report's scan time moves. */
export function SecurityScanPanel({ report, onReport }: { report: SecurityScanReport | null; onReport(report: SecurityScanReport): void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [modeBusy, setModeBusy] = useState(false);
  if (!report) return null;
  const flagged = report.sources.filter((source) => source.findings.length > 0);
  const shown = report.sources.filter((source) => source.findings.length > 0 || source.stale);
  const setMode = async (mode: SecurityScanMode) => {
    setModeBusy(true);
    try {
      onReport(await setSecurityScanMode(mode));
    } catch { /* the mode stays as it was; a retry is one click away */ } finally { setModeBusy(false); }
  };
  const refresh = async () => onReport(await fetchSecurityScanReport());
  const scanAll = async () => {
    setBusy("all");
    try {
      const before = report.scannedAt;
      await runSecurityScan();
      for (let i = 0; i < 10; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const next = await fetchSecurityScanReport();
        onReport(next);
        if (next.scannedAt !== before) break;
      }
    } catch { /* the report stays as it was; a retry is one click away */ } finally { setBusy(null); }
  };
  const rescan = async (source: (typeof report.sources)[number]) => {
    const key = securityScanSourceKey(source);
    setBusy(`rescan:${key}`);
    try {
      onReport(await runSecurityScan(source.kind === "mcp" ? { server: source.id } : { skill: source.id, botId: source.botId }));
    } catch { /* the report stays as it was */ } finally { setBusy(null); }
  };
  const dismiss = async (source: (typeof report.sources)[number]) => {
    const key = securityScanSourceKey(source);
    setBusy(`dismiss:${key}`);
    try {
      await dismissSecurityScan(key);
      await refresh();
    } catch { /* the report stays as it was */ } finally { setBusy(null); }
  };
  return (
    <section data-security-scan aria-labelledby="security-scan-title" className="mt-4 rounded-2xl border border-hairline/50 bg-card px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", flagged.length ? "bg-danger/10 text-danger" : "bg-success/10 text-success")}>
          {flagged.length ? <ShieldAlert size={19} /> : <ShieldCheck size={19} />}
        </div>
        <div className="min-w-0 flex-[1_1_220px]">
          <h4 id="security-scan-title" className="text-[14px] font-medium text-ink">{t("security-scan.title")}</h4>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">{flagged.length ? t("security-scan.subtitle") : t("security-scan.none")}</p>
        </div>
        <button type="button" disabled={busy !== null} onClick={() => void scanAll()}
          className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-40">
          {busy === "all" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {t(busy === "all" ? "security-scan.scanning" : "security-scan.scanAll")}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-secondary">
        <label htmlFor="security-scan-mode" className="font-medium text-ink">{t("security-scan.mode")}</label>
        <select id="security-scan-mode" value={report.mode} disabled={modeBusy} onChange={(event) => void setMode(event.target.value as SecurityScanMode)}
          className="rounded-lg border border-hairline/50 bg-card px-2 py-1.5 text-[12px] text-ink disabled:opacity-40">
          {SECURITY_SCAN_MODES.map((mode) => (
            <option key={mode} value={mode}>{t(`security-scan.mode.${mode}`)}</option>
          ))}
        </select>
        <span className="min-w-0 flex-[1_1_200px] leading-relaxed">{t(`security-scan.mode.${report.mode}Hint`)}</span>
      </div>
      {shown.map((source) => {
        const key = securityScanSourceKey(source);
        return (
          <div key={key} className="mt-3 rounded-xl border border-hairline/50 px-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 truncate text-[13px] font-medium text-ink">{source.label}</span>
              <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-ink-secondary">{t(`security-scan.kind.${source.kind}`)}</span>
              {source.worst && <SecurityScanSeverityBadge severity={source.worst} />}
              {source.stale && <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[11px] text-warning">{t("security-scan.stale")}</span>}
              <span className="text-[12px] text-ink-tertiary">{source.findings.length === 0 && source.stale ? t("security-scan.staleHint") : t(source.findings.length === 1 ? "security-scan.finding.one" : "security-scan.finding.many", { count: source.findings.length })}</span>
              <span className="ml-auto flex items-center gap-1">
                <button type="button" disabled={busy !== null} onClick={() => void rescan(source)}
                  className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-40">
                  {busy === `rescan:${key}` ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} {t("security-scan.rescan")}
                </button>
                <button type="button" disabled={busy !== null} onClick={() => void dismiss(source)}
                  className="rounded-lg px-2 py-1.5 text-[12px] text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-40">
                  {busy === `dismiss:${key}` ? <Loader2 size={13} className="animate-spin" /> : null} {t("security-scan.dismiss")}
                </button>
              </span>
            </div>
            <ul className="mt-2 space-y-2">
              {source.findings.map((finding) => (
                <li key={finding.id} className="text-[12px] leading-relaxed">
                  <span className="font-medium text-ink">{finding.rule}</span>
                  <span className="text-ink-secondary"> — {finding.reason}</span>
                  <span className="mt-0.5 block truncate font-mono text-[11px] text-ink-tertiary" title={finding.evidence}>
                    {finding.tool ?? (finding.file ? `${finding.file}${finding.line ? `:${finding.line}` : ""}` : finding.evidence)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
