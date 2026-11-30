import { useCallback, useEffect, useState } from "react";

import { CheckCircle2, CircleAlert } from "lucide-react";

import { unlessRefused } from "@/lib/admin-scope";
import { t } from "@/lib/i18n";
import { ApiError } from "@/state/api";
import { api } from "@/state/store";
import { SettingRow, SettingsGroup, SettingsRows } from "./SettingsPrimitives";

type SetupHealthCheck = {
  id: string;
  title: string;
  status: "ok" | "problem" | "fixed" | "failed";
  summary: string;
  fixable: boolean;
  instruction?: string;
  fixed?: string;
};

type SetupHealthGroup = { id: "server" | "ai-key" | "apps"; checks: SetupHealthCheck[] };

type SetupHealthResponse = {
  counts: { checked: number; problems: number; fixed: number; blocking: number };
  groups: SetupHealthGroup[];
  fixed?: SetupHealthCheck;
};

const GROUP_TITLE = {
  server: "settings.health.group.server",
  "ai-key": "settings.health.group.ai-key",
  apps: "settings.health.group.apps",
} as const;

/** Settings → Advanced → Setup health check: the doctor's checks grouped into server, AI key and apps, each
 * problem with a Fix button that runs the doctor's safe repair for that one check. */
export function SetupHealthCheck() {
  const [report, setReport] = useState<SetupHealthResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [fixing, setFixing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const next = await unlessRefused("/api/setup-health", () => api<SetupHealthResponse>("/api/setup-health"), null);
      setReport(next);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const fix = async (checkId: string) => {
    if (fixing) return;
    setFixing(checkId);
    setNotice(null);
    try {
      const next = await api<SetupHealthResponse>("/api/setup-health/fix", { method: "POST", body: JSON.stringify({ checkId }) });
      setReport(next);
      if (next.fixed?.fixed) setNotice(t("settings.health.fixed", { detail: next.fixed.fixed }));
    } catch (error) {
      if (error instanceof ApiError) {
        const body = error.body as { error?: string } | undefined;
        setNotice(body?.error ?? t("settings.health.fixFailed"));
      } else {
        setNotice(t("settings.health.fixFailed"));
      }
    } finally {
      setFixing(null);
    }
  };

  return (
    <SettingsGroup label={t("settings.health.title")} block="setup-health" description={t("settings.health.description")}>
      <SettingsRows>
        {!report && !failed && (
          <SettingRow title={t("settings.health.checking")} subtitle={undefined}>{null}</SettingRow>
        )}
        {failed && (
          <SettingRow title={t("settings.health.failed")} subtitle={undefined}>
            <button type="button" onClick={() => void load()} className="ui-button">{t("settings.health.retry")}</button>
          </SettingRow>
        )}
        {report && (<>
          <SettingRow
            title={report.counts.problems === 0 ? t("settings.health.allOk") : t("settings.health.problems", { count: report.counts.problems, checked: report.counts.checked })}
            subtitle={notice ?? undefined}
          >{null}</SettingRow>
          {report.groups.map((group) => group.checks.length > 0 && (
            <div key={group.id} data-setup-health-group={group.id}>
              <h4 className="px-4 pt-3 text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">{t(GROUP_TITLE[group.id])}</h4>
              {group.checks.map((check) => (
                <SettingRow
                  key={check.id}
                  title={check.title}
                  subtitle={<>{check.summary}{check.instruction ? ` ${check.instruction}` : ""}</>}
                  leading={check.status === "ok" || check.status === "fixed"
                    ? <CheckCircle2 size={20} aria-hidden="true" className="text-success" />
                    : <CircleAlert size={20} aria-hidden="true" className="text-warning" />}
                  message={check.fixed ? <span className="text-success">{check.fixed}</span> : undefined}
                >
                  {(check.status === "problem" || check.status === "failed") && check.fixable && (
                    <button type="button" onClick={() => void fix(check.id)} disabled={fixing !== null} aria-label={t("settings.health.fixAria", { check: check.title })} className="ui-button">
                      {fixing === check.id ? t("settings.health.fixing") : t("settings.health.fix")}
                    </button>
                  )}
                </SettingRow>
              ))}
            </div>
          ))}
        </>)}
      </SettingsRows>
    </SettingsGroup>
  );
}
