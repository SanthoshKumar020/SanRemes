import { useEffect, useRef } from "react";

import { TemplateJobCard } from "@/components/TemplateJobCard";
import { t } from "@/lib/i18n";
import { OUTCOME_TEMPLATES } from "@/lib/outcome-templates";
import type { StartedOutcome } from "@/lib/start-outcome";

export function FirstWinBeat({ onDone }: { onDone: (started: StartedOutcome | null) => void }) {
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
        {templates.map((template) => (
          <TemplateJobCard key={template.id} template={template} freshBot onStarted={onDone}
            primary={template.id === "clean-csv"} />
        ))}
      </ul>
      <button type="button" onClick={() => onDone(null)}
        className="mt-5 self-center rounded text-[13px] leading-[18px] text-ink-secondary underline-offset-2 hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
        {t("onboarding.first.skip")}
      </button>
    </div>
  );
}
