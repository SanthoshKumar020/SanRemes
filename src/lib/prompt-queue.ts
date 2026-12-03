/** The prompt queue's cards and their targets, as pure data. A card is
 * queued until its Play action drains it: nothing is sent on add, on
 * re-order, or on load — only Play sends, one card at a time, into the
 * card's own target. Queue state is local (localStorage); a drained card
 * records where it went. */
export type PromptTargetMode = "new-session" | "existing-session" | "project" | "profile-session";

export type PromptCardStatus = "queued" | "drained";

export interface PromptCard {
  id: string;
  prompt: string;
  botId: string;
  mode: PromptTargetMode;
  threadId: string | null;
  projectId: string | null;
  profileId: string | null;
  status: PromptCardStatus;
  createdAt: number;
  drainedAt: number | null;
  drainedTo: string | null;
}

export interface PromptCardInput {
  prompt: string;
  botId: string;
  mode: PromptTargetMode;
  threadId?: string | null;
  projectId?: string | null;
  profileId?: string | null;
}

export const PROMPT_QUEUE_KEY = "sanremes.promptQueue.v1";

export const PROMPT_TARGET_MODES: { mode: PromptTargetMode; label: string }[] = [
  { mode: "new-session", label: "New session" },
  { mode: "existing-session", label: "Existing session" },
  { mode: "project", label: "Project" },
  { mode: "profile-session", label: "Profile's session" },
];

export function createPromptCard(input: PromptCardInput, now: () => number = Date.now): PromptCard | null {
  const prompt = input.prompt.trim();
  const botId = input.botId.trim();
  if (!prompt || !botId) return null;
  if (input.mode === "existing-session" && !input.threadId?.trim()) return null;
  if (input.mode === "project" && !input.projectId?.trim()) return null;
  if (input.mode === "profile-session" && (!input.threadId?.trim() || !input.profileId?.trim())) return null;
  return {
    id: `pq-${now().toString(36)}-${Math.floor(Math.random() * 0xffff).toString(16)}`,
    prompt,
    botId,
    mode: input.mode,
    threadId: input.threadId?.trim() ?? null,
    projectId: input.projectId?.trim() ?? null,
    profileId: input.profileId?.trim() ?? null,
    status: "queued",
    createdAt: now(),
    drainedAt: null,
    drainedTo: null,
  };
}

export interface QueueBot {
  id: string;
  name: string;
  threadId: string;
  tasks: { threadId: string; title: string; projectId?: string }[];
  projects: { id: string; name: string }[];
}

export type ResolvedTarget =
  | { ok: true; botId: string; threadId: string | null; projectId: string | null; label: string }
  | { ok: false; error: string };

/** Where a card goes, resolved against the bots on hand. A missing bot, session or project is an error, never a silent fallback. */
export function resolveTarget(card: PromptCard, bots: QueueBot[]): ResolvedTarget {
  const bot = bots.find((one) => one.id === card.botId);
  if (!bot) return { ok: false, error: "That bot is gone." };
  if (card.mode === "new-session") return { ok: true, botId: bot.id, threadId: null, projectId: null, label: `New session with ${bot.name}` };
  if (card.mode === "project") {
    const project = bot.projects.find((one) => one.id === card.projectId);
    if (!project) return { ok: false, error: "That project is gone." };
    return { ok: true, botId: bot.id, threadId: null, projectId: project.id, label: `New session in ${project.name} with ${bot.name}` };
  }
  if (card.mode === "existing-session") {
    const task = bot.tasks.find((one) => one.threadId === card.threadId);
    if (!task) return { ok: false, error: "That session is gone." };
    return { ok: true, botId: bot.id, threadId: task.threadId, projectId: null, label: `${task.title || "Session"} with ${bot.name}` };
  }
  const owner = bots.find((one) => one.tasks.some((task) => task.threadId === card.threadId));
  const task = owner?.tasks.find((one) => one.threadId === card.threadId);
  if (!owner || !task) return { ok: false, error: "That profile session is gone." };
  return { ok: true, botId: owner.id, threadId: task.threadId, projectId: null, label: `${task.title || "Session"} in profile ${card.profileId}` };
}

/** Drain one card: it leaves the queue with where it went recorded. */
export function drainCard(card: PromptCard, destination: string, now: () => number = Date.now): PromptCard {
  if (card.status === "drained") return card;
  return { ...card, status: "drained", drainedAt: now(), drainedTo: destination };
}

export function requeueCard(card: PromptCard): PromptCard {
  return { ...card, status: "queued", drainedAt: null, drainedTo: null };
}

/** The oldest queued card — Play drains one at a time, oldest first. */
export function nextQueued(cards: PromptCard[]): PromptCard | null {
  return cards.filter((card) => card.status === "queued").sort((a, b) => a.createdAt - b.createdAt)[0] ?? null;
}

function isCard(value: unknown): value is PromptCard {
  if (!value || typeof value !== "object") return false;
  const card = value as Record<string, unknown>;
  return (
    typeof card.id === "string" &&
    typeof card.prompt === "string" &&
    typeof card.botId === "string" &&
    typeof card.mode === "string" &&
    (card.status === "queued" || card.status === "drained")
  );
}

export function loadQueue(storage: Pick<Storage, "getItem">): PromptCard[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(PROMPT_QUEUE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCard);
  } catch {
    return [];
  }
}

export function saveQueue(storage: Pick<Storage, "setItem">, cards: PromptCard[]): void {
  try {
    storage.setItem(PROMPT_QUEUE_KEY, JSON.stringify(cards));
  } catch {
    return;
  }
}
