// The allowlisted Telegram commands. Security: only the linked chat may run them (pairing via /start <code> is the
// one exception), there is no shell and no free-form execution path: every command maps to one named provider.
export const TELEGRAM_COMMANDS = ["help", "status", "companies", "needs", "ask", "pause", "resume", "unlink"] as const;
export type TelegramCommand = (typeof TELEGRAM_COMMANDS)[number];

export interface TelegramCommandDeps {
  linkedChatId(): number | null;
  /** Consume a pairing code for this chat; true when it linked. */
  tryPair(code: string, chatId: number, username: string | null): boolean;
  status(): string;
  companies(): string;
  needs(): string;
  /** Hand a question to the coordinator/default bot; resolves with the honest receipt line. */
  ask(text: string): Promise<string>;
  pause(): string;
  resume(): string;
  unlink(): Promise<string> | string;
}

export const HELP_TEXT = [
  "SanRemes commands:",
  "/status — bots, companies and anything waiting on you",
  "/companies — your companies",
  "/needs — what needs you now",
  "/ask <question> — ask your SanRemes bot",
  "/pause — pause every bot (no new work)",
  "/resume — resume every bot",
  "/unlink — disconnect this chat",
  "/help — this list",
].join("\n");

const NOT_LINKED = "This chat is not linked to SanRemes. Open SanRemes Settings → Telegram and scan the pairing code.";
const UNKNOWN = `Unknown command. Send /help for the list.`;

/** Parse `/name@BotName rest` into name + rest; null when the text is not a command. */
export function parseCommand(text: string): { name: string; rest: string } | null {
  const match = /^\/([a-z]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/u.exec(text.trim());
  if (!match) return null;
  return { name: match[1]!, rest: (match[2] ?? "").trim() };
}

export async function handleTelegramText(
  input: { chatId: number; username: string | null; text: string },
  deps: TelegramCommandDeps,
): Promise<string> {
  const parsed = parseCommand(input.text);
  if (parsed?.name === "start") {
    if (deps.linkedChatId() === input.chatId) return `Already linked.\n\n${HELP_TEXT}`;
    if (parsed.rest && deps.tryPair(parsed.rest, input.chatId, input.username)) {
      return `Linked to SanRemes.\n\n${HELP_TEXT}`;
    }
    return "That pairing code is expired or already used. Open SanRemes Settings → Telegram for a fresh code.";
  }
  if (deps.linkedChatId() !== input.chatId) return NOT_LINKED;
  if (!parsed) return UNKNOWN;
  switch (parsed.name as TelegramCommand) {
    case "help": return HELP_TEXT;
    case "status": return deps.status();
    case "companies": return deps.companies();
    case "needs": return deps.needs();
    case "ask": return parsed.rest ? deps.ask(parsed.rest) : "Usage: /ask <question>";
    case "pause": return deps.pause();
    case "resume": return deps.resume();
    case "unlink": return deps.unlink();
    default: return UNKNOWN;
  }
}
