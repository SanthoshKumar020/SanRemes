import { useEffect, useRef } from "react";
import { Users } from "lucide-react";

import { SanRemesAvatar } from "@/components/Avatar";
import { t } from "@/lib/i18n";
import { OUTCOME_TEMPLATES } from "@/lib/outcome-templates";
import { readyBot } from "@/lib/ready-bots";
import { templateBlocked, useStartOutcome, type StartedOutcome } from "@/lib/start-outcome";
import { useStore } from "@/state/store";

export function FirstWinBeat({ onDone }: { onDone: (started: StartedOutcome | null) => void }) {
  const { state } = useStore();
  const { startTemplate, systemBusyId, useError, dialog } = useStartOutcome({
    freshBot: true,
    onStarted: (started) => onDone(started),
  });
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>("[data-primary]")?.focus({ preventScroll: true });
  }, []);
  const templates = [...OUTCOME_TEMPLATES].sort((a, b) => (a.id === "clean-csv" ? -1 : b.id === "clean-csv" ? 1 : 0));

  return (
    <div ref={root} data-first-win="" className="mx-auto flex w-full max-w-md flex-col px-6 py-10">
      <h2 id="welcome-title" className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-ink">
        {t("onboarding.first.title")}
      </h2>
      <p className="mt-1 text-[15px] leading-[22px] text-ink-secondary">{t("onboarding.first.subtitle")}</p>
      <ul className="mt-5 flex flex-col gap-2">
        {templates.map((template) => {
          const blocked = templateBlocked(template, state.config);
          const busy = systemBusyId === template.targetId;
          const bot = template.kind === "bot" ? readyBot(template.targetId) : undefined;
          return (
            <li key={template.id} className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
              {bot
                ? <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
                : <Users size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{template.name}</p>
                <p className="truncate text-[12px] text-ink-tertiary">{template.outcome}</p>
                {blocked && <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t(blocked)}</p>}
              </div>
              <button type="button" disabled={Boolean(blocked) || busy} data-primary={template.id === "clean-csv" || undefined}
                onClick={() => startTemplate(template)}
                title={blocked ? t(blocked) : undefined}
                className="ui-button ui-button-sm shrink-0 touch:min-h-10">
                {busy ? t("clarity.systems.using") : t("clarity.create.start")}
              </button>
            </li>
          );
        })}
      </ul>
      {useError && <p role="alert" className="mt-3 text-[13px] leading-[18px] text-danger">{useError}</p>}
      <button type="button" onClick={() => onDone(null)}
        className="mt-5 self-center rounded text-[13px] leading-[18px] text-ink-secondary underline-offset-2 hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
        {t("onboarding.first.skip")}
      </button>
      {dialog}
    </div>
  );
}
