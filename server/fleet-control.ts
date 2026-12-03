// fleet-control: change all bots' models from the phone, over Telegram.
// The control surface is the existing Telegram path (Batch E's
// telegram-notify notifier hook): a command arrives as text, the change is
// validated against the known model catalog, applied through an injected
// applier, recorded in a local change log, and confirmed back over the
// same channel with the existing Telegram sender. There is no inbound
// Telegram receiver in SanRemes — the connector helper only sends — so
// commands arrive at POST /api/fleet-control/command, the endpoint a
// Telegram update forwarder posts to. No new phone transport or pairing
// flow is built here. The model switch itself needs the live bot store,
// which only server/index.ts holds; the applier is injected so that
// wiring can land without growing index.ts.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const FLEET_CONTROL_FILE = "fleet-control-changes.json";

export interface FleetBot {
  id: string;
  name: string;
  model: string;
}

export type FleetCommand =
  | { kind: "set-model"; bot: string; model: string }
  | { kind: "list-models" }
  | { kind: "list-fleet" }
  | { kind: "help" }
  | { kind: "unknown"; text: string };

export interface FleetChange {
  id: string;
  botId: string | null;
  botName: string;
  model: string;
  status: "applied" | "pending" | "refused";
  reason: string | null;
  via: string;
  at: number;
}

export interface FleetControlOptions {
  listBots: () => FleetBot[];
  catalog: string[];
  /** Applies the switch; returns false when the bot or model cannot be applied. */
  setModel: (botId: string, model: string) => boolean;
  /** Confirms back over Telegram; failures are recorded, never thrown. */
  notify: (chatId: string, text: string) => Promise<void>;
  dataDir?: string;
  now?: () => number;
}

/** Parse a Telegram command. Bot and model are single tokens; anything else is help. */
export function parseFleetCommand(text: string): FleetCommand {
  const clean = text.trim();
  if (/^\/model\s+\S+\s+\S+\s*$/i.test(clean)) {
    const [, bot, model] = /^\/model\s+(\S+)\s+(\S+)\s*$/i.exec(clean) ?? [];
    return { kind: "set-model", bot: bot ?? "", model: model ?? "" };
  }
  if (/^\/models\s*$/i.test(clean)) return { kind: "list-models" };
  if (/^\/fleet\s*$/i.test(clean)) return { kind: "list-fleet" };
  if (/^\/help\s*$/i.test(clean) || /^\/start\s*$/i.test(clean)) return { kind: "help" };
  return { kind: "unknown", text: clean.slice(0, 200) };
}

export const FLEET_HELP =
  "Fleet Control: /model <bot> <model> changes one bot's model, /fleet lists every bot and its model, /models lists the models I know.";

function readChanges(dataDir: string): FleetChange[] {
  const path = join(dataDir, FLEET_CONTROL_FILE);
  if (!existsSync(path)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { changes?: unknown }).changes)) return [];
    return ((parsed as { changes: unknown[] }).changes).filter(
      (entry): entry is FleetChange => Boolean(entry) && typeof entry === "object" && typeof (entry as FleetChange).id === "string",
    );
  } catch {
    return [];
  }
}

function writeChanges(dataDir: string, changes: FleetChange[]): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(join(dataDir, FLEET_CONTROL_FILE), `${JSON.stringify({ version: 1, changes }, null, 2)}\n`, { mode: 0o600 });
}

function resolveBot(bots: FleetBot[], name: string): FleetBot | FleetBot[] | null {
  const clean = name.trim().toLowerCase();
  const exact = bots.find((bot) => bot.name.toLowerCase() === clean || bot.id.toLowerCase() === clean);
  if (exact) return exact;
  const prefixed = bots.filter((bot) => bot.name.toLowerCase().startsWith(clean) || bot.id.toLowerCase().startsWith(clean));
  if (prefixed.length === 1) return prefixed[0]!;
  if (prefixed.length > 1) return prefixed;
  return null;
}

/** The fleet controller: parse, validate, apply, record, confirm. */
export function createFleetControl(options: FleetControlOptions): {
  handleText(text: string, chatId: string): Promise<{ reply: string; change: FleetChange | null }>;
  status(): { bots: FleetBot[]; catalog: string[]; changes: FleetChange[] };
  applyPending(id: string): FleetChange | null;
  changes(): FleetChange[];
} {
  const dataDir = options.dataDir ?? DATA_DIR;
  const now = options.now ?? Date.now;
  let counter = 0;

  function record(change: Omit<FleetChange, "id">): FleetChange {
    counter += 1;
    const entry: FleetChange = { ...change, id: `fc-${now().toString(36)}-${counter}` };
    writeChanges(dataDir, [entry, ...readChanges(dataDir)].slice(0, 200));
    return entry;
  }

  async function reply(chatId: string, text: string): Promise<void> {
    try {
      await options.notify(chatId, text);
    } catch {
      return;
    }
  }

  return {
    async handleText(text, chatId) {
      const command = parseFleetCommand(text);
      if (command.kind === "help") {
        await reply(chatId, FLEET_HELP);
        return { reply: FLEET_HELP, change: null };
      }
      if (command.kind === "list-models") {
        const replyText = options.catalog.length > 0 ? `Models I know:\n${options.catalog.map((model) => `- ${model}`).join("\n")}` : "I know no models yet.";
        await reply(chatId, replyText);
        return { reply: replyText, change: null };
      }
      if (command.kind === "list-fleet") {
        const bots = options.listBots();
        const replyText =
          bots.length > 0
            ? `Fleet:\n${bots.map((bot) => `- ${bot.name}: ${bot.model}`).join("\n")}`
            : "I cannot see the fleet from here yet.";
        await reply(chatId, replyText);
        return { reply: replyText, change: null };
      }
      if (command.kind === "unknown") {
        const replyText = `I did not understand that. ${FLEET_HELP}`;
        await reply(chatId, replyText);
        return { reply: replyText, change: null };
      }
      const bots = options.listBots();
      const resolved = resolveBot(bots, command.bot);
      if (resolved === null) {
        const replyText = `I do not know a bot called ${command.bot}. Send /fleet to see the fleet.`;
        const change = record({ botId: null, botName: command.bot, model: command.model, status: "refused", reason: "unknown bot", via: "telegram", at: now() });
        await reply(chatId, replyText);
        return { reply: replyText, change };
      }
      if (Array.isArray(resolved)) {
        const replyText = `${command.bot} matches more than one bot: ${resolved.map((bot) => bot.name).join(", ")}. Send the full name.`;
        const change = record({ botId: null, botName: command.bot, model: command.model, status: "refused", reason: "ambiguous bot", via: "telegram", at: now() });
        await reply(chatId, replyText);
        return { reply: replyText, change };
      }
      if (!options.catalog.includes(command.model)) {
        const replyText = `I do not know the model ${command.model}. Send /models to see the models I know.`;
        const change = record({ botId: resolved.id, botName: resolved.name, model: command.model, status: "refused", reason: "unknown model", via: "telegram", at: now() });
        await reply(chatId, replyText);
        return { reply: replyText, change };
      }
      const applied = options.setModel(resolved.id, command.model);
      if (!applied) {
        const replyText = `I could not change ${resolved.name} to ${command.model} from here. Change it in the app's model picker.`;
        const change = record({ botId: resolved.id, botName: resolved.name, model: command.model, status: "pending", reason: "no bot store wired", via: "telegram", at: now() });
        await reply(chatId, replyText);
        return { reply: replyText, change };
      }
      const replyText = `${resolved.name} is now on ${command.model}.`;
      const change = record({ botId: resolved.id, botName: resolved.name, model: command.model, status: "applied", reason: null, via: "telegram", at: now() });
      await reply(chatId, replyText);
      return { reply: replyText, change };
    },

    status() {
      return { bots: options.listBots(), catalog: options.catalog, changes: readChanges(dataDir) };
    },

    applyPending(id) {
      const changes = readChanges(dataDir);
      const change = changes.find((entry) => entry.id === id);
      if (!change || change.status !== "pending" || !change.botId) return null;
      if (!options.setModel(change.botId, change.model)) return change;
      const applied: FleetChange = { ...change, status: "applied", reason: null };
      writeChanges(dataDir, changes.map((entry) => (entry.id === id ? applied : entry)));
      return applied;
    },

    changes() {
      return readChanges(dataDir);
    },
  };
}
