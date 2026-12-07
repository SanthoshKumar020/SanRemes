import { useEffect, useRef } from "react";

import type { Bot } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { useBotSettingsDerived } from "../bot-settings/useBotSettingsDerived";
import { BotPanel } from "./PanelShell";
import { BOT_PANEL_ID, sidePanelCls, useSidePanelLeave } from "./side-panel";

/** The bot panel as the app shows it: one panel for both modes, eight tabs, no second settings dialog. */
export function BotPanelHost({ bot, overlay = false }: {
  bot: Bot;
  overlay?: boolean;
}) {
  const section = useStoreSelector((state) => state.botSettingsSection);
  const derived = useBotSettingsDerived(bot);
  const dispatch = useStoreDispatch();
  const panelRef = useRef<HTMLElement | null>(null);
  useSidePanelLeave(panelRef);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    panel?.focus();

    const onKey = (event: KeyboardEvent) => {
      const nested = panel?.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]');
      if (nested && nested.getClientRects().length > 0) return;
      // A dialog portaled to document.body (the bot's full instructions) owns a key pressed with focus outside this panel.
      if (panel && event.target instanceof Node && !panel.contains(event.target)) return;
      // A popover or field inside that already handled this Escape keeps the panel open.
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        dispatch({ type: "toggleSettings", open: false });
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus();
    };
  }, [dispatch]);

  return (
    <aside
      ref={panelRef}
      id={BOT_PANEL_ID}
      role="dialog"
      aria-labelledby="bot-settings-title"
      tabIndex={-1}
      className={sidePanelCls(overlay, false)}
    >
      <BotPanel
        bot={bot}
        derived={derived}
        linkedSection={section}
        onClose={() => dispatch({ type: "toggleSettings", open: false })}
      />
    </aside>
  );
}
