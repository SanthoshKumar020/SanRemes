/** Slash commands typed at the start of a message. Handled in the panel, like
 * Claude Code's / commands, instead of being sent to the bot. */

export interface SlashCommand {
  name: string;
  description: string;
}

export const SLASH_COMMANDS: SlashCommand[] = [
  { name: "new", description: "Start a new chat" },
  { name: "chat", description: "Chat mode: ask and discuss — nothing changes, nothing runs" },
  { name: "plan", description: "Plan mode: the bot plans, you approve, then it builds" },
  { name: "build", description: "Build mode: the bot builds directly, behind the permission mode" },
  { name: "clear", description: "Clear this chat's messages (the thread stays on the server)" },
  { name: "history", description: "Pick an earlier chat to reopen" },
  { name: "model", description: "Show which bot or provider and model answer, and switch bots" },
  { name: "mode", description: "Pick the permission mode: Ask, Always allow, or Full control" },
  { name: "doc", description: "Make a PDF or Word document from this chat" },
  { name: "usage", description: "Show the connection, the thread, and the call limit" },
  { name: "compact", description: "Compact this chat's history: drop the oldest turns, keep the system prompt and the latest turns" },
  { name: "index", description: "Search the workspace code index: /index <name>" },
  { name: "sql", description: "Data-engineer SQL pack: /sql generate|explain|dry-run <request>" },
  { name: "schema", description: "Re-read the dbt schema.yml files in this workspace" },
  { name: "dbt", description: "Scaffold a dbt model: /dbt <name>" },
  { name: "dag", description: "Scaffold an Airflow DAG: /dag <name>" },
  { name: "handoff", description: "Save this chat as a hand-off another bot can pick up" },
  { name: "retry", description: "Retry the connection to SanRemes" },
  { name: "help", description: "List these commands" },
];

export function slashHelp(): string {
  return SLASH_COMMANDS.map((command) => `/${command.name} — ${command.description}`).join("\n");
}

/** The slash command at the start of the text, if any. Anything else is a
 * plain message, even when it contains a slash later on. */
export function parseSlash(text: string): { name: string; args: string } | null {
  const match = text.trimStart().match(/^\/([a-zA-Z][a-zA-Z0-9_-]*)(?:\s+(.*))?$/s);
  if (!match) return null;
  return { name: match[1].toLowerCase(), args: (match[2] ?? "").trim() };
}

/** True when the text is a slash command the panel knows. Unknown commands
 * are answered with the help list, not sent to the bot. */
export function isKnownSlash(name: string): boolean {
  return SLASH_COMMANDS.some((command) => command.name === name);
}
