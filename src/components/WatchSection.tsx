import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Plus, Trash2 } from "lucide-react";

import { t } from "@/lib/i18n";
import { relativeTime } from "@/lib/memory";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { WATCH_TEMPLATES, type WatchTemplate } from "@/lib/watch-templates";
import { api, useStore } from "@/state/store";
import { Select } from "./Select";
import { SettingsGroup } from "./SettingsPrimitives";

interface BrowserWatch {
  id: string;
  name: string;
  url: string;
  routineId: string;
  digest: string;
  lastCheckedAt: string | null;
  lastChangedAt: string | null;
}

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

export function WatchSection() {
  const { state, dispatch } = useStore();
  const canManage = useOwnerOrAdmin() === true;
  const bots = useMemo(() => state.bots.filter((bot) => !bot.hidden), [state.bots]);
  const [botId, setBotId] = useState("");
  const bot = bots.find((candidate) => candidate.id === botId) ?? bots[0] ?? null;
  const routines = useMemo(
    () => state.routines.filter((routine) => routine.botId === bot?.id),
    [state.routines, bot?.id],
  );
  const [watches, setWatches] = useState<BrowserWatch[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [routineId, setRoutineId] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  const urlRef = useRef<HTMLInputElement>(null);
  const routine = routines.find((candidate) => candidate.id === routineId) ?? routines[0] ?? null;
  const routineNeedsCheck = routine !== null && !(routine.checks ?? []).includes("browser");

  useEffect(() => {
    if (!bot) {
      setWatches([]);
      return;
    }
    let alive = true;
    setWatches(null);
    setLoadError(false);
    api(`/api/bots/${bot.id}/browser-watches`)
      .then((result: { watches?: BrowserWatch[] }) => {
        if (alive) setWatches(result.watches ?? []);
      })
      .catch(() => {
        if (alive) {
          setWatches([]);
          setLoadError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [bot?.id]);

  useEffect(() => {
    setRoutineId((current) => (routines.some((candidate) => candidate.id === current) ? current : routines[0]?.id ?? ""));
  }, [routines]);

  const addNamed = async (nameValue: string, urlValue: string) => {
    if (!bot || !routine || adding) return;
    const trimmedName = nameValue.trim();
    const trimmedUrl = urlValue.trim();
    if (!trimmedName || !isHttpUrl(trimmedUrl)) {
      setAddError(true);
      return;
    }
    setAdding(true);
    setAddError(false);
    try {
      if (routineNeedsCheck) {
        const patched: { routine: typeof routine } = await api(`/api/routines/${routine.id}`, {
          method: "PATCH",
          body: JSON.stringify({ checks: [...(routine.checks ?? []), "browser"] }),
        });
        dispatch({ type: "routinePatched", routine: patched.routine });
      }
      const saved: { watches: BrowserWatch[] } = await api(`/api/bots/${bot.id}/browser-watches`, {
        method: "POST",
        body: JSON.stringify({ name: trimmedName, url: trimmedUrl, routineId: routine.id }),
      });
      setWatches(saved.watches);
      setName("");
      setUrl("");
    } catch {
      setAddError(true);
    } finally {
      setAdding(false);
    }
  };

  const add = () => void addNamed(name, url);

  /** A template with a fixed address enables in one tap; the others prefill the name and wait
   * for the page address, with the cursor in that field. */
  const useTemplate = (template: WatchTemplate) => {
    if (!bot || !routine || adding) return;
    if (!template.url) {
      setName(t(template.nameKey));
      setUrl("");
      setAddError(false);
      requestAnimationFrame(() => urlRef.current?.focus());
      return;
    }
    void addNamed(t(template.nameKey), template.url);
  };

  const remove = (watch: BrowserWatch) => {
    if (!bot) return;
    setRemoveError(false);
    api(`/api/bots/${bot.id}/browser-watches/${watch.id}`, { method: "DELETE" })
      .then((result: { watches: BrowserWatch[] }) => setWatches(result.watches))
      .catch(() => setRemoveError(true));
  };

  const routineName = (id: string) => routines.find((candidate) => candidate.id === id)?.name ?? id;

  return (
    <SettingsGroup label={t("clarity.watch.title")} description={t("clarity.watch.line")} block="watches">
      {bots.length > 1 && (
        <div className="mb-3 flex items-center gap-3">
          <label htmlFor="clarity-watch-bot" className="shrink-0 text-[13px] text-ink-secondary">{t("clarity.watch.bot")}</label>
          <Select id="clarity-watch-bot" value={bot?.id ?? ""} onChange={(event) => setBotId(event.target.value)} className="max-w-[240px]">
            {bots.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
            ))}
          </Select>
        </div>
      )}
      {watches === null && <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.watch.checking")}</p>}
      {loadError && <div role="alert" className="text-[13px] text-danger">{t("clarity.watch.loadFailed")}</div>}
      {watches !== null && watches.length === 0 && !loadError && (
        <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.watch.empty")}</p>
      )}
      {watches !== null && watches.length > 0 && (
        <ul className="flex flex-col gap-2">
          {watches.map((watch) => (
            <li key={watch.id} className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
              <div className="flex items-start gap-3">
                <Eye size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-ink">{watch.name}</div>
                  <div className="truncate text-[12px] text-ink-secondary">{watch.url}</div>
                  <div className="mt-0.5 text-[12px] text-ink-secondary">
                    {routineName(watch.routineId)}
                    {` · ${watch.lastCheckedAt ? t("clarity.watch.lastChecked", { time: relativeTime(new Date(watch.lastCheckedAt).getTime()) }) : t("clarity.watch.neverChecked")}`}
                    {watch.lastChangedAt ? ` · ${t("clarity.watch.changed", { time: relativeTime(new Date(watch.lastChangedAt).getTime()) })}` : ""}
                  </div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => remove(watch)}
                    aria-label={t("clarity.watch.remove")}
                    className="shrink-0 rounded p-1 text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {removeError && <div role="alert" className="mt-2 text-[12px] text-danger">{t("clarity.watch.removeFailed")}</div>}
      {canManage && bot && routines.length > 0 && (
        <div className="mt-3">
          <p className="mb-2 text-[12px] font-medium text-ink-tertiary">{t("clarity.watch.templates.title")}</p>
          <p className="mb-2 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.watch.templates.line")}</p>
          <ul className="flex flex-col gap-2">
            {WATCH_TEMPLATES.map((template) => (
              <li key={template.id} className="flex items-center gap-3 rounded-xl border border-hairline bg-card px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink">{t(template.nameKey)}</span>
                  <span className="block truncate text-[13px] text-ink-secondary">{t(template.descriptionKey)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => useTemplate(template)}
                  disabled={adding}
                  className="ui-button ui-button-sm shrink-0 disabled:opacity-50"
                >
                  {t("clarity.watch.templates.use")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canManage && bot && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
          {routines.length === 0 ? (
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.watch.noRoutines")}</p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor="clarity-watch-name" className="text-[12px] font-medium text-ink-secondary">{t("clarity.watch.name")}</label>
                <input
                  id="clarity-watch-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={t("clarity.watch.namePlaceholder")}
                  className="w-full rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent/50"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="clarity-watch-url" className="text-[12px] font-medium text-ink-secondary">{t("clarity.watch.url")}</label>
                <input
                  id="clarity-watch-url"
                  ref={urlRef}
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder={t("clarity.watch.urlPlaceholder")}
                  inputMode="url"
                  className="w-full rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent/50"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="clarity-watch-routine" className="text-[12px] font-medium text-ink-secondary">{t("clarity.watch.routine")}</label>
                <Select id="clarity-watch-routine" value={routine?.id ?? ""} onChange={(event) => setRoutineId(event.target.value)}>
                  {routines.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
                  ))}
                </Select>
              </div>
              {routineNeedsCheck && <p className="text-[12px] leading-[16px] text-ink-secondary">{t("clarity.watch.checkOff")}</p>}
              {addError && <div role="alert" className="text-[12px] text-danger">{t("clarity.watch.addFailed")}</div>}
              <div>
                <button type="button" onClick={() => void add()} disabled={adding || !name.trim() || !isHttpUrl(url.trim())} className="ui-button ui-button-sm ui-button-primary">
                  <Plus size={14} aria-hidden="true" />
                  {t(adding ? "clarity.watch.adding" : "clarity.watch.add")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </SettingsGroup>
  );
}
