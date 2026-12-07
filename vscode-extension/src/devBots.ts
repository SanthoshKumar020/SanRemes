/** Development bots built into the extension: the 66 engineering templates
 * from the desktop gallery, bundled as data so the extension works
 * standalone — no desktop app, no Bot API call. Templates adapted from
 * agency-agents (MIT), https://github.com/msitarzewski/agency-agents —
 * full licence text: third_party/agency-agents/LICENSE. */

import { DEV_BOTS_ENGINEERING } from "./devBotsEngineering";
import { DEV_BOTS_ENGINEERING_2 } from "./devBotsEngineering2";
import { DEV_BOTS_ENGINEERING_3 } from "./devBotsEngineering3";

export interface DevBot {
  id: string;
  name: string;
  title: string;
  description: string;
  /** The bot's full persona: becomes the system prompt for the chat. */
  soul: string;
  tryAsking: string[];
}

/** All 66 development bots, in gallery order. */
export const DEV_BOTS: readonly DevBot[] = [
  ...DEV_BOTS_ENGINEERING,
  ...DEV_BOTS_ENGINEERING_2,
  ...DEV_BOTS_ENGINEERING_3,
];

export function devBotById(id: string): DevBot | undefined {
  return DEV_BOTS.find((bot) => bot.id === id);
}

/** Name, title or description contains the query (case-insensitive).
 * An empty query matches everything, so the picker can list all 66. */
export function searchDevBots(query: string): DevBot[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...DEV_BOTS];
  return DEV_BOTS.filter((bot) =>
    [bot.name, bot.title, bot.description].some((field) => field.toLowerCase().includes(needle)),
  );
}
