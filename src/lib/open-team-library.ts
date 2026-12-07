/** Ask the Templates library to open on one ready-made bot: the command palette's way of jumping to a
 * bot that does not exist yet. Home and the sidebar both listen; whichever library is mounted opens. */
const OPEN_EVENT = "sanremes:open-team-library";

export function openTeamLibrary(readyBotId?: string): void {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { readyBotId: readyBotId ?? null } }));
}

export function onOpenTeamLibrary(handler: (readyBotId: string | null) => void): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ readyBotId?: string | null }>).detail;
    handler(typeof detail?.readyBotId === "string" ? detail.readyBotId : null);
  };
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}
