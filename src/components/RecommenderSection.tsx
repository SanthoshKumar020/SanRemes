import { useMemo, useRef, useState } from "react";
import { Search, Users } from "lucide-react";

import { CapabilityBadges } from "@/components/CapabilityBadges";
import { TemplateJobCard } from "@/components/TemplateJobCard";
import { configuredAppSlugs, readyBotBadges, useAppLabels, type CapabilityBadge } from "@/lib/bot-capabilities";
import { t } from "@/lib/i18n";
import { OUTCOME_TEMPLATES } from "@/lib/outcome-templates";
import { readyBot, readyBotBestFor, readyBotCopy } from "@/lib/ready-bots";
import { recommend, type Recommendation } from "@/lib/recommend";
import { useStartOutcome } from "@/lib/start-outcome";
import { deleteSavedTemplate, downloadSavedTemplate, exportSavedTemplate, importSavedTemplate, savedAsOutcomeTemplate, updateSavedTemplate, useSavedTemplates, type SavedTemplate } from "@/lib/saved-templates";
import { useSystems } from "@/lib/systems";
import { useStore } from "@/state/store";
import { SanRemesAvatar } from "./Avatar";

export function RecommenderSection() {
  const { state } = useStore();
  const { systems, loading: systemsLoading } = useSystems();
  const [query, setQuery] = useState("");
  const { startRecommendation, systemBusyId, useError, dialog } = useStartOutcome();
  const appLabels = useAppLabels();
  const saved = useSavedTemplates();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      importSavedTemplate(await file.text());
      setImportError(null);
    } catch {
      setImportError(t("savedTemplates.importFailed"));
    }
  };
  const recommendations = useMemo(() => recommend(query, systems), [query, systems]);
  const described = query.trim().length > 0;
  const top = recommendations[0] ?? null;
  const startTop = () => {
    if (top) startRecommendation(top);
  };

  return (
    <section data-home-section="recommender" aria-label={t("clarity.recommend.title")}>
      <div className="rounded-xl border border-hairline bg-card p-4">
        <label htmlFor="recommender-query" className="block text-[17px] font-semibold leading-6 text-ink">
          {t("clarity.recommend.title")}
        </label>
        <form className="mt-3 flex items-stretch gap-2" onSubmit={(event) => { event.preventDefault(); startTop(); }}>
          <div className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-lg bg-inset px-3">
            <Search size={16} className="shrink-0 text-ink-secondary" aria-hidden="true" />
            <input id="recommender-query" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder={t("clarity.recommend.placeholder")} dir="auto"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-tertiary focus:outline-none" />
          </div>
          <button type="submit" disabled={!top || systemBusyId === top.id}
            className="ui-button touch:min-h-12">
            {t("clarity.recommend.start")}
          </button>
        </form>

        {described && recommendations.length > 0 && (
          <div className="mt-3">
            <h3 className="mb-2 text-[12px] font-medium text-ink-secondary">{t("clarity.recommend.suggested")}</h3>
            <ul className="flex flex-col gap-2">
              {recommendations.map((recommendation) => {
                const bot = recommendation.kind === "bot" ? readyBot(recommendation.id) : undefined;
                return (
                  <RecommendationRow key={`${recommendation.kind}:${recommendation.id}`} recommendation={recommendation}
                    badges={bot ? readyBotBadges(bot, { configuredApps: configuredAppSlugs(state.config), appLabels }) : []}
                    busy={systemBusyId === recommendation.id} onStart={() => startRecommendation(recommendation)} />
                );
              })}
            </ul>
          </div>
        )}
        {described && recommendations.length === 0 && !systemsLoading && (
          <p role="status" className="mt-3 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.recommend.noMatch")}</p>
        )}
      </div>

      <h3 className="mt-5 text-[13px] font-medium leading-[18px] text-ink-secondary">{t("clarity.outcomes.title")}</h3>
      <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t("clarity.outcomes.subtitle")}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {OUTCOME_TEMPLATES.map((template) => (
          <TemplateJobCard key={template.id} template={template} />
        ))}
      </ul>

      {saved.length > 0 && (
        <>
          <h3 className="mt-5 text-[13px] font-medium leading-[18px] text-ink-secondary">{t("savedTemplates.title")}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {saved.map((entry) => editingId === entry.id ? (
              <SavedTemplateEditor key={entry.id} entry={entry} onDone={() => setEditingId(null)} />
            ) : (
              <TemplateJobCard key={entry.id} template={savedAsOutcomeTemplate(entry)}
                onDelete={() => deleteSavedTemplate(entry.id)}
                onSaveEdit={(patch) => updateSavedTemplate(entry.id, patch)}
                onEdit={() => setEditingId(entry.id)}
                onExport={() => downloadSavedTemplate(entry)}
                shareText={exportSavedTemplate(entry)} />
            ))}
          </ul>
          <div className="mt-2">
            <input ref={importRef} type="file" accept=".json,application/json" className="hidden"
              onChange={(event) => { void importFile(event.target.files?.[0]); event.target.value = ""; }} />
            <button type="button" onClick={() => importRef.current?.click()} className="ui-button ui-button-sm touch:min-h-10">
              {t("savedTemplates.import")}
            </button>
            {importError && <p role="alert" className="mt-2 text-[13px] leading-[18px] text-danger">{importError}</p>}
          </div>
        </>
      )}
      {useError && <p role="alert" className="mt-3 text-[13px] leading-[18px] text-danger">{useError}</p>}

      {dialog}
    </section>
  );
}

function RecommendationRow({ recommendation, badges, busy, onStart }: {
  recommendation: Recommendation;
  badges: CapabilityBadge[];
  busy: boolean;
  onStart: () => void;
}) {
  const bot = recommendation.kind === "bot" ? readyBot(recommendation.id) : undefined;
  const kind = bot ? readyBotCopy(bot).title : t("clarity.recommend.team");
  return (
    <li className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      {bot
        ? <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
        : <Users size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-ink">{recommendation.name} · {kind}</p>
        <p className="truncate text-[12px] text-ink-tertiary">{recommendation.outcome}</p>
        {bot && <p className="truncate text-[12px] text-ink-tertiary">{t("readyBots.bestFor", { text: readyBotBestFor(bot) })}</p>}
        <CapabilityBadges badges={badges} />
      </div>
      <button type="button" disabled={busy} onClick={onStart}
        className="ui-button ui-button-sm shrink-0 touch:min-h-10">
        {busy ? t("clarity.systems.using") : recommendation.kind === "bot" ? t("readyBots.add") : t("clarity.systems.use")}
      </button>
    </li>
  );
}

/** A saved job's name, opening step and outcome, edited in place. */
function SavedTemplateEditor({ entry, onDone }: { entry: SavedTemplate; onDone: () => void }) {
  const [name, setName] = useState(entry.name);
  const [firstTask, setFirstTask] = useState(entry.firstTask);
  const [outcome, setOutcome] = useState(entry.outcome);
  const valid = name.trim().length > 0 && firstTask.trim().length > 0 && outcome.trim().length > 0;
  const save = () => {
    if (!valid) return;
    updateSavedTemplate(entry.id, { name, firstTask, outcome });
    onDone();
  };
  return (
    <li className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      <h4 className="text-[13px] font-medium text-ink">{t("savedTemplates.editTitle")}</h4>
      <label className="mt-2 block text-[12px] text-ink-secondary">{t("savedTemplates.name")}
        <input value={name} onChange={(event) => setName(event.target.value)}
          className="mt-0.5 block w-full rounded-lg bg-inset px-2 py-1.5 text-[13px] text-ink focus:outline-none" />
      </label>
      <label className="mt-2 block text-[12px] text-ink-secondary">{t("savedTemplates.firstTask")}
        <textarea value={firstTask} onChange={(event) => setFirstTask(event.target.value)} rows={2}
          className="mt-0.5 block w-full rounded-lg bg-inset px-2 py-1.5 text-[13px] text-ink focus:outline-none" />
      </label>
      <label className="mt-2 block text-[12px] text-ink-secondary">{t("savedTemplates.outcome")}
        <textarea value={outcome} onChange={(event) => setOutcome(event.target.value)} rows={2}
          className="mt-0.5 block w-full rounded-lg bg-inset px-2 py-1.5 text-[13px] text-ink focus:outline-none" />
      </label>
      <div className="mt-2 flex gap-1">
        <button type="button" disabled={!valid} onClick={save} className="ui-button ui-button-sm touch:min-h-10">{t("common.save")}</button>
        <button type="button" onClick={onDone} className="ui-button ui-button-sm touch:min-h-10">{t("common.cancel")}</button>
      </div>
    </li>
  );
}
