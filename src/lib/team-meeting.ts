import type { Bot, Group, Message } from "@/state/store";
import { goalCoordinatorForComposer, roomRouteForComposer } from "./group-routing";
import { t } from "./i18n";

export type MeetingMember = Pick<
  Bot,
  "id" | "name" | "title" | "description" | "chiefOfStaff" | "hidden" | "activity" | "busy"
> & { tasks?: Array<{ threadId: string; activity?: Bot["activity"] }> };
export type MeetingGroup = Pick<Group, "defaultResponder" | "busyBotId" | "working" | "holds" | "threadId">;

export type MemberLiveStatus = "working" | "waiting" | "held" | "idle" | "unavailable";

export function memberLiveStatus(member: MeetingMember, group: MeetingGroup): MemberLiveStatus {
  if (group.holds?.[member.id]) return "held";
  if (group.busyBotId === member.id) return "working";
  const task = member.tasks?.find((candidate) => candidate.threadId === group.threadId);
  if (task?.activity === "waiting-on-you" || member.activity === "waiting-on-you") return "waiting";
  if (member.activity === "working" || member.busy) return "working";
  if (member.activity === "dead" || member.activity === "no-signal") return "unavailable";
  return "idle";
}

/** The bot's current task as its tile reads it: the room thread's task first,
 * then any task it is busy on. Generic thread titles say nothing, so they
 * read as no task rather than inventing one. */
export function currentTaskText(
  member: MeetingMember & { tasks?: Array<{ threadId: string; title?: string; busy?: boolean; activity?: Bot["activity"] }> },
  group: MeetingGroup,
): string | undefined {
  const tasks = member.tasks ?? [];
  const current = tasks.find((task) => task.threadId === group.threadId)
    ?? tasks.find((task) => task.busy || task.activity === "working" || task.activity === "waiting-on-you");
  const title = current?.title?.trim();
  return title && title !== "New thread" ? title : undefined;
}

export function lastBotMessage(
  messages: readonly Message[],
  botId: string,
): Message | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.kind === "text" && message.text && message.from?.botId === botId) return message;
  }
  return undefined;
}

/** What the meeting shows and reads aloud: the room's own messages since the meeting started. */
export function meetingTranscript(messages: readonly Message[], startedAt: number): Message[] {
  return messages.filter(
    (message) => message.at >= startedAt && message.kind === "text" && Boolean(message.text),
  );
}

const TOPICS: Array<{ words: string[]; tokens: string[] }> = [
  { words: ["test", "qa", "quality", "bug", "regression"], tokens: ["test", "qa", "quality"] },
  {
    words: ["build", "code", "implement", "develop", "feature", "fix", "deploy", "ship"],
    tokens: ["dev", "engineer", "code", "build"],
  },
  { words: ["doc", "document", "write", "readme", "note"], tokens: ["doc", "writer"] },
  { words: ["research", "investigat", "explore", "look into"], tokens: ["research"] },
  { words: ["design", "ui", "layout", "mock"], tokens: ["design"] },
];

function topicTarget(text: string, members: MeetingMember[]): MeetingMember | null {
  const asked = text.toLowerCase();
  const matches = new Set<MeetingMember>();
  for (const topic of TOPICS) {
    if (!topic.words.some((word) => asked.includes(word))) continue;
    for (const member of members) {
      const haystack = `${member.name} ${member.title} ${member.description ?? ""}`.toLowerCase();
      if (topic.tokens.some((token) => haystack.includes(token))) matches.add(member);
    }
  }
  return matches.size === 1 ? [...matches][0]! : null;
}

export interface RoutedQuestion {
  target: MeetingMember;
  addressedText: string;
  viaChief: boolean;
}

export interface UnroutedQuestion {
  target: null;
  ambiguous: boolean;
}

/**
 * Who answers a meeting question, and how the room is asked. Delivery always
 * uses the room's existing mechanism: one `sendGroup` with the question, the
 * target @-mentioned so the room's own routing (`roomRouteForComposer`) sends
 * it to that bot. The Chief (the room's `chiefOfStaff` bot, else its lead)
 * is the fallback: a question with no named bot and no clear topic goes to
 * the Chief, who answers and routes it on.
 */
export function routeMeetingQuestion(
  text: string,
  members: MeetingMember[],
  group: MeetingGroup,
): RoutedQuestion | UnroutedQuestion | null {
  const trimmed = text.trim();
  if (!trimmed || members.length === 0) return null;
  const available = members.filter((member) => !member.hidden);
  if (available.length === 0) return null;
  const mentioned = roomRouteForComposer(trimmed, available, { defaultResponder: { kind: "mentions" } });
  if (mentioned.ambiguous) return { target: null, ambiguous: true };
  if (mentioned.responders.length === 1) {
    return { target: mentioned.responders[0]!, addressedText: trimmed, viaChief: false };
  }
  if (mentioned.responders.length > 1) {
    // An explicit @everyone stays addressed to the room; the Chief coordinates it.
    const chief = available.find((bot) => bot.chiefOfStaff)
      ?? goalCoordinatorForComposer(trimmed, available, group)
      ?? available[0]!;
    return { target: chief, addressedText: trimmed, viaChief: true };
  }
  const topic = topicTarget(trimmed, available);
  if (topic) {
    const addressed = trimmed.toLowerCase().includes(`@${topic.name.toLowerCase()}`)
      ? trimmed
      : `@${topic.name} ${trimmed}`;
    return { target: topic, addressedText: addressed, viaChief: false };
  }
  const chief = goalCoordinatorForComposer(trimmed, available, group) ?? available[0]!;
  // The Chief is named so only the Chief answers and routes the question on.
  return { target: chief, addressedText: `@${chief.name} ${trimmed}`, viaChief: true };
}

/** The Chief reports first, then the rest of the room in room order. */
export function statusRoundOrder(members: MeetingMember[]): MeetingMember[] {
  const chief = members.find((member) => member.chiefOfStaff);
  return chief ? [chief, ...members.filter((member) => member.id !== chief.id)] : [...members];
}

export function statusRoundPrompt(member: MeetingMember): string {
  return `@${member.name} ${t("teamMeeting.statusRound.ask")}`;
}
