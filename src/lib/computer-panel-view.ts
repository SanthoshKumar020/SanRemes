export type ComputerPanelView = "computer" | "browser" | "routines" | "files" | "data" | "replay";

type PanelTabsContext = { power: boolean };

export function computerPanelTabs({ power }: PanelTabsContext): ComputerPanelView[] {
  return power
    ? ["computer", "routines", "browser", "data", "replay"]
    : ["computer", "browser", "data", "files", "replay"];
}

export function resolveComputerPanelView(view: ComputerPanelView, context: PanelTabsContext): ComputerPanelView {
  return computerPanelTabs(context).includes(view) ? view : "computer";
}

const STORAGE_PREFIX = "sanremes-computer-panel-view";

function storageKey(botId: string): string {
  return `${STORAGE_PREFIX}:${botId}`;
}

export function readComputerPanelView(
  botId: string,
  storage: Pick<Storage, "getItem"> = localStorage,
): ComputerPanelView {
  try {
    const value = storage.getItem(storageKey(botId));
    if (value === "browser" || value === "routines" || value === "files" || value === "data" || value === "replay") return value;
  } catch {
  }
  return "computer";
}

export function writeComputerPanelView(
  botId: string,
  view: ComputerPanelView,
  storage: Pick<Storage, "setItem"> = localStorage,
): void {
  try {
    storage.setItem(storageKey(botId), view);
  } catch {
  }
}
