import { useEffect, useState } from "react";

import { api } from "@/state/store";
import { approvalModeOptions } from "@/lib/approval-mode-options";
import { t } from "@/lib/i18n";
import { allowlistCount, botDayCaps, botSafetySummary } from "@/lib/safety-dashboard";
import { formatTokens, formatUsd } from "@/lib/usage";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { openBotSettings } from "../../bot-panel/panel-link";
import { SettingsEmptyRow, SettingsGroup, SettingsLinkRow, SettingsRows } from "../../SettingsPrimitives";
import type { CapState, UsageCapView } from "../../UsageCaps";

/** The Safety center's overview: every bot's approval mode, sends, app access, saved commands and daily limit.
 * Approval modes and allowlists live in each bot's panel; this table only reads them, and a row opens that panel.
 * Allowlist counts and caps come from their own endpoints, which refuse non-admins: when either refuses, its
 * column is left out rather than shown as zero. */
export function SafetyDashboard() {
  const dispatch = useStoreDispatch();
  const bots = useStoreSelector((state) => state.bots.filter((bot) => !bot.hidden));
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [caps, setCaps] = useState<readonly CapState[] | null>(null);

  useEffect(() => {
    let current = true;
    void api<{ counts: Record<string, number> }>("/api/bots/command-allowlist/counts")
      .then((body) => { if (current) setCounts(body.counts); })
      .catch(() => { if (current) setCounts(null); });
    void api<UsageCapView>("/api/usage/caps")
      .then((view) => { if (current) setCaps(view.caps); })
      .catch(() => { if (current) setCaps(null); });
    return () => { current = false; };
  }, []);

  const modeChip = (mode: string) => approvalModeOptions().find((option) => option.mode === mode)?.chip ?? mode;
  const counted = (one: "clarity.safety.dashboard.appsOne" | "clarity.safety.dashboard.allowlistOne" | "clarity.safety.dashboard.standingOne",
    many: "clarity.safety.dashboard.appsSome" | "clarity.safety.dashboard.allowlist" | "clarity.safety.dashboard.standing", count: number) =>
    count === 1 ? t(one) : t(many, { count: String(count) });

  const facts = (botId: string, summary: ReturnType<typeof botSafetySummary>): string => {
    const parts = [
      summary.outboundAsks ? t("clarity.safety.dashboard.outboundAsk") : t("clarity.safety.dashboard.outboundAllow"),
      summary.apps.kind === "all"
        ? t("clarity.safety.dashboard.appsAll")
        : summary.apps.kind === "none"
          ? t("clarity.safety.dashboard.appsNone")
          : counted("clarity.safety.dashboard.appsOne", "clarity.safety.dashboard.appsSome", summary.apps.count),
    ];
    const saved = allowlistCount(counts, botId);
    if (saved !== null) parts.push(counted("clarity.safety.dashboard.allowlistOne", "clarity.safety.dashboard.allowlist", saved));
    if (summary.standingApprovals > 0) parts.push(counted("clarity.safety.dashboard.standingOne", "clarity.safety.dashboard.standing", summary.standingApprovals));
    if (caps !== null) {
      const day = botDayCaps(botId, caps);
      if (day.length === 0) parts.push(t("clarity.safety.dashboard.capNone"));
      else {
        for (const cap of day) {
          if (cap.reached) parts.push(t("clarity.safety.dashboard.capReached"));
          else {
            const amount = cap.unit === "usd" ? formatUsd(cap.used) : formatTokens(Math.round(cap.used));
            const limit = cap.unit === "usd" ? formatUsd(cap.limit) : formatTokens(Math.round(cap.limit));
            parts.push(t("clarity.safety.dashboard.cap", { used: amount, limit }));
          }
        }
      }
    }
    return parts.join(" · ");
  };

  return (
    <SettingsGroup label={t("clarity.safety.dashboard.title")} description={t("clarity.safety.dashboard.line")} block="safety-dashboard"
      footnote={t("clarity.safety.dashboard.footnote")}>
      {bots.length === 0 ? (
        <SettingsEmptyRow>{t("clarity.safety.dashboard.empty")}</SettingsEmptyRow>
      ) : (
        <SettingsRows>
          {bots.map((bot) => {
            const summary = botSafetySummary(bot);
            return (
              <SettingsLinkRow key={bot.id} title={bot.name} subtitle={facts(bot.id, summary)} value={modeChip(summary.approvalMode)}
                onClick={() => openBotSettings(dispatch, "permissions", { botId: bot.id })} />
            );
          })}
        </SettingsRows>
      )}
    </SettingsGroup>
  );
}
