import { useEffect, useRef } from "react";

import { attachThread, useSystems } from "./systems";
import { parseTrySystemHash } from "./system-share";
import { useShowThreads } from "./thread-preferences";
import { openBot, useStore } from "@/state/store";
import { replaceUrl } from "./replace-url";

/** A `#try-system=<id>` link opens that System attached to a chat, once, then clears the hash. */
export function useTrySystemLink(): void {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const { systems, loading } = useSystems();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || loading) return;
    const id = parseTrySystemHash(globalThis.location?.hash ?? "");
    if (!id) return;
    handled.current = true;
    const url = new URL(globalThis.location.href);
    url.hash = "";
    replaceUrl(`${url.pathname}${url.search}`);
    const system = systems.find((candidate) => candidate.id === id);
    const bot = state.bots.find((candidate) => !candidate.hidden && candidate.id === state.selectedId)
      ?? state.bots.find((candidate) => !candidate.hidden);
    if (!system || !bot) return;
    void attachThread(bot.threadId, system.id)
      .then(() => openBot(dispatch, bot, showThreads))
      .catch(() => {});
  }, [loading, systems, state.bots, state.selectedId, dispatch, showThreads]);
}
