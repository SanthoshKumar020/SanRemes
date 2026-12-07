import { Monitor } from "lucide-react";
import { cn } from "@/lib/cn";
import { rememberComputerPanelOpen } from "@/lib/computer-panel-focus";
import { t } from "@/lib/i18n";
import { placeLabelKey, type EffectivePlace } from "@/lib/place";
import type { Action, Bot } from "@/state/store";
import { ELEVATED_FLOAT, ELEVATED_HOVER } from "./elevated";

/** The bot's computer, as text beside the panel button: which computer it runs on, and whether it is working now.
 * The text is the status; the button still opens the panel, so this adds no header button. The live dot on the
 * button stays browser-only, as the header test pins. */
export function ChatComputerStatus({ bot, place, busy, computerOpen, dispatch }: {
  bot: Bot;
  place: EffectivePlace;
  busy: boolean;
  computerOpen: boolean;
  dispatch: (action: Action) => void;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", busy ? "animate-pulse bg-success" : "bg-ink-tertiary")} />
      <span className="truncate text-[12px] leading-5 text-ink-secondary @max-4xl/chathead:hidden">
        {busy ? t("sidebar.preview.working") : t(placeLabelKey(place))}
      </span>
      <button
        data-tour="computer"
        onClick={(event) => { if (!computerOpen) rememberComputerPanelOpen({ botId: bot.id, opener: event.currentTarget, tabs: event.detail === 0 }); dispatch({ type: "toggleComputer" }); }}
        className={cn(
          "relative",
          "flex size-9 items-center justify-center rounded-full touch:size-11", ELEVATED_FLOAT, ELEVATED_HOVER,
          computerOpen ? "text-accent" : "text-ink-secondary hover:text-ink",
        )}
        title={t("chat.computer")} aria-label={busy && place === "browser" ? `${t("chat.computer")}, ${t("place.live")}` : t("chat.computer")}
      >
        <Monitor size={16} />{busy && place === "browser" && <span aria-hidden="true" className="absolute right-1 top-1 size-1.5 animate-pulse rounded-full bg-success" data-testid="computer-button-live" />}
      </button>
    </span>
  );
}
