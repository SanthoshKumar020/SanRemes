import { useEffect, useMemo, useState } from "react";
import { BookOpen, Brain } from "lucide-react";

import { t } from "@/lib/i18n";
import { buildTeamMapSections } from "@/lib/team-map";
import { useShowThreads } from "@/lib/thread-preferences";
import { api, openBot, useStore, type Bot } from "@/state/store";
import { EmptyState } from "./EmptyState";

interface TeamMemoryEntry {
  id: string;
  name: string;
  detail: string;
  source: { botId: string; botName: string };
}

interface SectionMemory {
  key: string;
  label: string;
  contextText: string;
  entries: TeamMemoryEntry[];
}

function SharedRow({ label, detail, from }: { label: string; detail?: string; from: string }) {
  return (
    <li className="flex min-w-0 items-start gap-2 rounded-lg bg-inset px-2.5 py-2">
      <BookOpen size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-ink">{label}</div>
        {detail && <div className="line-clamp-2 text-[12px] leading-[16px] text-ink-secondary">{detail}</div>}
        <div className="mt-0.5 truncate text-[12px] text-ink-tertiary">{from}</div>
      </div>
    </li>
  );
}

/** What each bot knows and shares, drawn from the memory that already exists: a section's shared notes, and the
 * team-memory entries bots saved. An edge is shown only where the data says so: an entry names the bot that saved it,
 * and shared notes belong to every bot in their section. */
export function MemoryGraphSection() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const bots = useMemo(() => state.bots.filter((bot) => !bot.hidden), [state.bots]);
  const sections = useMemo(() => {
    const names = [...new Set([...(state.sections ?? []), ...state.groups.flatMap((group) => (group.section ? [group.section] : []))])];
    return buildTeamMapSections(bots, names);
  }, [bots, state.sections, state.groups]);
  const [memory, setMemory] = useState<SectionMemory[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setMemory(null);
    setFailed(false);
    void Promise.all(sections.map(async (section): Promise<SectionMemory> => {
      const query = `section=${encodeURIComponent(section.key)}`;
      const [context, team] = await Promise.allSettled([
        api(`/api/section-context?${query}`) as Promise<{ label: string; text: string }>,
        api(`/api/team-memory?${query}`) as Promise<{ entries?: TeamMemoryEntry[] }>,
      ]);
      return {
        key: section.key,
        label: context.status === "fulfilled" ? context.value.label : section.name,
        contextText: context.status === "fulfilled" ? context.value.text.trim() : "",
        entries: team.status === "fulfilled" ? team.value.entries ?? [] : [],
      };
    })).then((loaded) => {
      if (!alive) return;
      setMemory(loaded);
    }).catch(() => {
      if (alive) setFailed(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections.map((section) => section.key).join(",")]);

  if (bots.length === 0) return null;
  const sharedCount = (memory ?? []).reduce((count, section) => count + section.entries.length + (section.contextText ? 1 : 0), 0);
  const open = (bot: Bot) => openBot(dispatch, bot, showThreads);
  const firstBot = bots[0] ?? null;

  return (
    <section aria-label={t("clarity.memory.title")} className="shrink-0 border-t border-hairline/40 bg-panel px-6 py-4">
      <div className="flex items-center gap-2">
        <Brain size={16} aria-hidden="true" className="text-ink-secondary" />
        <h2 className="text-[13px] font-semibold text-ink">{t("clarity.memory.title")}</h2>
      </div>
      <p className="mt-1 text-[12px] text-ink-secondary">{t("clarity.memory.line")}</p>
      {memory === null && !failed && <p className="mt-3 text-[13px] text-ink-secondary">{t("clarity.memory.checking")}</p>}
      {failed && <div role="alert" className="mt-3 text-[13px] text-danger">{t("clarity.memory.loadFailed")}</div>}
      {memory !== null && sharedCount === 0 && (
        <EmptyState
          icon={Brain}
          title={t("clarity.memory.emptyTitle")}
          body={t("clarity.memory.empty")}
          firstStep={t("clarity.memory.emptyFirst")}
          action={firstBot ? { label: t("clarity.memory.openBot", { name: firstBot.name }), onClick: () => open(firstBot) } : undefined}
          className="mt-3 flex flex-col items-start gap-2"
        />
      )}
      {memory !== null && sharedCount > 0 && (
        <div className="mt-3 flex flex-col gap-4">
          {memory.map((section) => {
            const sectionBots = sections.find((candidate) => candidate.key === section.key);
            const members = [...(sectionBots?.chiefs ?? []), ...(sectionBots?.members ?? [])];
            if (members.length === 0 && section.entries.length === 0 && !section.contextText) return null;
            return (
              <div key={section.key}>
                <div className="text-[12px] font-medium text-ink-tertiary">{section.label}</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {members.map((bot) => (
                    <button
                      key={bot.id}
                      type="button"
                      onClick={() => open(bot)}
                      title={t("clarity.memory.openBot", { name: bot.name })}
                      className="rounded-full border border-hairline/60 bg-card px-2.5 py-1 text-[12px] font-medium text-ink hover:bg-raised"
                    >
                      {bot.name}
                    </button>
                  ))}
                </div>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {section.contextText && (
                    <SharedRow
                      label={t("clarity.memory.sharedNotes", { name: section.label })}
                      detail={section.contextText}
                      from={members.map((bot) => bot.name).join(", ")}
                    />
                  )}
                  {section.entries.map((entry) => {
                    const saver = bots.find((bot) => bot.id === entry.source.botId);
                    return (
                      <SharedRow
                        key={entry.id}
                        label={entry.name}
                        detail={entry.detail}
                        from={t("clarity.memory.savedBy", { name: saver?.name ?? entry.source.botName })}
                      />
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
