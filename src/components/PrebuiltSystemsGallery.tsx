import { useState } from "react";

import { t } from "@/lib/i18n";
import { attachThread, useSystems, type SystemRecord } from "@/lib/systems";
import { useShowThreads } from "@/lib/thread-preferences";
import { openBot, useStore } from "@/state/store";

/** Flagship first: the game dev crew, then the creative teams. */
export const FLAGSHIP_SYSTEM_IDS = [
  "system-game-dev-team",
  "system-tamil-reel-script",
  "system-100x-marketing",
  "system-seo-growth",
  "system-engineering-team",
] as const;

export function orderPrebuiltSystems(systems: readonly SystemRecord[]): SystemRecord[] {
  const rank = new Map<string, number>(FLAGSHIP_SYSTEM_IDS.map((id, index) => [id, index]));
  return [...systems].sort((a, b) => (rank.get(a.id) ?? FLAGSHIP_SYSTEM_IDS.length) - (rank.get(b.id) ?? FLAGSHIP_SYSTEM_IDS.length));
}

function SystemCard({ system, busy, onUse }: { system: SystemRecord; busy: boolean; onUse: (system: SystemRecord) => void }) {
  return (
    <article className="rounded-xl border border-hairline bg-card p-4">
      <h3 dir="auto" className="truncate text-[13px] font-medium leading-[18px] text-ink">{system.name}</h3>
      {system.description && (
        <p dir="auto" className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{system.description}</p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[12px] leading-4 text-ink-tertiary">{t("clarity.systems.builtIn")}</span>
        <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={busy} onClick={() => onUse(system)}>
          {busy ? t("clarity.systems.using") : t("clarity.systems.use")}
        </button>
      </div>
    </article>
  );
}

/** The ready-made teams, built into the app: pick one and it opens in a chat with that team's instructions attached. */
export function PrebuiltSystemsGallery({ limit }: { limit?: number }) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const { systems, loading, error, refresh } = useSystems();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [useError, setUseError] = useState("");
  const bots = state.bots.filter((bot) => !bot.hidden);
  const selected = bots.find((bot) => bot.id === state.selectedId) ?? bots[0] ?? null;

  const useSystem = async (system: SystemRecord) => {
    if (!selected) {
      dispatch({ type: "newBot" });
      return;
    }
    setBusyId(system.id);
    setUseError("");
    try {
      await attachThread(selected.threadId, system.id);
      openBot(dispatch, selected, showThreads);
    } catch {
      setUseError(t("clarity.systems.useFailed"));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <p className="text-[13px] leading-[18px] text-ink-secondary">{t("history.loading")}</p>;
  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[13px] leading-[18px] text-danger">{t("clarity.systems.loadFailed")}</p>
        <button type="button" className="ui-button touch:min-h-10" onClick={() => void refresh()}>{t("common.tryAgain")}</button>
      </div>
    );
  }
  const ordered = orderPrebuiltSystems(systems.filter((system) => system.builtin));
  if (ordered.length === 0) return <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.systems.empty")}</p>;
  const flagship = new Set<string>(FLAGSHIP_SYSTEM_IDS);
  const featured = ordered.filter((system) => flagship.has(system.id));
  const rest = ordered.filter((system) => !flagship.has(system.id));
  const shownFeatured = limit ? featured.slice(0, limit) : featured;
  const shownRest = limit ? [] : rest;

  return (
    <div data-prebuilt-gallery="" className="flex flex-col gap-3">
      {useError && <p role="alert" className="text-[13px] leading-[18px] text-danger">{useError}</p>}
      {!limit && <p className="text-[12px] font-medium leading-4 text-ink-tertiary">{t("clarity.systems.featured")}</p>}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {shownFeatured.map((system) => (
          <SystemCard key={system.id} system={system} busy={busyId === system.id} onUse={(item) => void useSystem(item)} />
        ))}
      </div>
      {shownRest.length > 0 && (
        <>
          {!limit && <p className="mt-3 text-[12px] font-medium leading-4 text-ink-tertiary">{t("clarity.systems.all")}</p>}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {shownRest.map((system) => (
              <SystemCard key={system.id} system={system} busy={busyId === system.id} onUse={(item) => void useSystem(item)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
