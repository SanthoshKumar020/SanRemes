import { useState } from "react";
import { api, type ConfigStatus } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { t } from "@/lib/i18n";
import { SettingRow, Switch } from "./SettingsPrimitives";

const ANALYTICS_DOC_URL = "https://github.com/SanthoshKumar020/SanRemes/blob/main/docs/analytics.md";

export function OffTheGridRow({ simple = false }: { simple?: boolean }) {
  const offTheGrid = useStoreSelector((s) => s.config?.features?.offTheGrid) === true;
  const dispatch = useStoreDispatch();
  const [busy, setBusy] = useState(false);
  const subtitle = (
    <>
      {t(simple ? "settings.simple.offTheGrid" : "settings.offTheGrid.subtitle")}{" "}
      <a href={ANALYTICS_DOC_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
        {t("settings.analytics.link")}
      </a>
    </>
  );
  return (
    <SettingRow title={t("settings.offTheGrid.title")} subtitle={subtitle}>
      <Switch
        checked={offTheGrid}
        aria-label={t("settings.offTheGrid.aria")}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void api<ConfigStatus>("/api/config", { method: "PUT", body: JSON.stringify({ features: { offTheGrid: !offTheGrid } }), timeoutMs: 10_000 })
            .then((config) => dispatch({ type: "configStatus", config }))
            .catch(() => {})
            .finally(() => setBusy(false));
        }}
      />
    </SettingRow>
  );
}
