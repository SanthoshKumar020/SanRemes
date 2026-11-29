/** Hand-off notes between bots: one bot writes what it did, what is open and
 * what it decided, and another bot reads it. There is no shared-memory route
 * on the server to carry one: the Bot API door exposes only a read-only
 * per-bot GET /hooks/api/bots/<id>/memory and /memory/file, and the desktop's
 * memory routes (/api/bots/<id>/memory, /memory/notes, /memory/skills) are
 * per-bot too. Until a server route exists, notes live in globalState and
 * travel as text the person pastes into the next bot's chat. */

export interface HandoffNoteInput {
  fromBotId: string;
  fromBotName?: string;
  /** The bot this is for; empty means any bot may pick it up. */
  toBotId?: string;
  title: string;
  summary: string;
  openTasks?: string[];
  keyDecisions?: string[];
  filesTouched?: string[];
  threadId?: string;
}

export interface HandoffNote extends Required<Omit<HandoffNoteInput, "fromBotName" | "toBotId" | "threadId">> {
  id: string;
  fromBotName?: string;
  toBotId?: string;
  threadId?: string;
  createdAt: string;
}

export interface MementoShape {
  get(key: string): unknown;
  update(key: string, value: unknown): PromiseLike<void>;
}

export const HANDOFFS_KEY = "sanremes.handoffs";
export const MAX_HANDOFFS = 20;
export const MAX_HANDOFF_TEXT_CHARS = 8_000;

/** The server route a shared-memory feature needs and does not have yet. */
export const SERVER_HANDOFF_GAP =
  "No server route carries a hand-off between bots: the Bot API door has only a read-only per-bot memory GET, and the desktop memory routes are per-bot. Hand-offs stay local until a shared route is added.";

export function createHandoff(input: HandoffNoteInput, now: Date = new Date()): HandoffNote {
  const clean = (items: string[] | undefined): string[] =>
    (items ?? []).map((item) => item.trim()).filter(Boolean);
  const at = now.toISOString();
  return {
    id: `handoff-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    fromBotId: input.fromBotId.trim(),
    ...(input.fromBotName?.trim() ? { fromBotName: input.fromBotName.trim() } : {}),
    ...(input.toBotId?.trim() ? { toBotId: input.toBotId.trim() } : {}),
    title: input.title.trim(),
    summary: input.summary.trim(),
    openTasks: clean(input.openTasks),
    keyDecisions: clean(input.keyDecisions),
    filesTouched: clean(input.filesTouched),
    ...(input.threadId?.trim() ? { threadId: input.threadId.trim() } : {}),
    createdAt: at,
  };
}

/** Every problem with a note, in plain words; empty means it can be saved. */
export function validateHandoff(note: HandoffNoteInput): string[] {
  const problems: string[] = [];
  if (!note.fromBotId?.trim()) problems.push("A hand-off needs the bot it comes from.");
  if (!note.title?.trim()) problems.push("A hand-off needs a title.");
  if (!note.summary?.trim()) problems.push("A hand-off needs a summary.");
  if (note.summary && note.summary.length > MAX_HANDOFF_TEXT_CHARS) problems.push("The summary is too long — keep it under 8,000 characters.");
  for (const [field, items] of [["openTasks", note.openTasks], ["keyDecisions", note.keyDecisions], ["filesTouched", note.filesTouched]] as const) {
    if (items && items.some((item) => item.length > MAX_HANDOFF_TEXT_CHARS)) problems.push(`One ${field} entry is too long — keep each under 8,000 characters.`);
  }
  return problems;
}

function section(title: string, items: string[]): string {
  if (items.length === 0) return "";
  return `## ${title}\n${items.map((item) => `- ${item}`).join("\n")}\n`;
}

export function handoffToMarkdown(note: HandoffNote): string {
  const from = note.fromBotName ? `${note.fromBotName} (${note.fromBotId})` : note.fromBotId;
  return [
    `# Hand-off: ${note.title}`,
    ``,
    `From ${from} · ${note.createdAt}${note.threadId ? ` · thread ${note.threadId}` : ""}`,
    ``,
    note.summary,
    ``,
    section("Open tasks", note.openTasks),
    section("Key decisions", note.keyDecisions),
    section("Files touched", note.filesTouched),
  ].join("\n").trimEnd() + "\n";
}

/** The text to paste into the next bot's chat so it can pick up where the last bot stopped. */
export function handoffToBotPrompt(note: HandoffNote): string {
  const lines = [
    "You are picking up work from another bot. Here is its hand-off — treat the open tasks as yours, and do not redo the key decisions without a reason.",
    "",
    handoffToMarkdown(note),
  ];
  return lines.join("\n");
}

export function isHandoffNote(value: unknown): value is HandoffNote {
  if (typeof value !== "object" || value === null) return false;
  const note = value as HandoffNote;
  return typeof note.id === "string" && typeof note.fromBotId === "string" &&
    typeof note.title === "string" && typeof note.summary === "string" &&
    Array.isArray(note.openTasks) && Array.isArray(note.keyDecisions) &&
    Array.isArray(note.filesTouched) && typeof note.createdAt === "string";
}

export class HandoffStore {
  constructor(private readonly store: MementoShape) {}

  list(): HandoffNote[] {
    const raw = this.store.get(HANDOFFS_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter(isHandoffNote).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  /** Notes for one bot: addressed to it, plus unaddressed notes any bot may take. */
  listForBot(botId: string): HandoffNote[] {
    return this.list().filter((note) => !note.toBotId || note.toBotId === botId);
  }

  async save(note: HandoffNote): Promise<void> {
    const rest = this.list().filter((item) => item.id !== note.id);
    await this.store.update(HANDOFFS_KEY, [note, ...rest].slice(0, MAX_HANDOFFS));
  }

  async remove(id: string): Promise<void> {
    await this.store.update(HANDOFFS_KEY, this.list().filter((item) => item.id !== id));
  }
}
