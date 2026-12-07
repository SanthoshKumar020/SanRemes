// A conversation @-mentioned in another conversation's composer, so the
// model answers with that conversation's context in view. Like dataContext,
// it travels as its own field (`topicMentions` on POST
// /api/bots/:id/messages), never inside the message text: the text stays
// exactly what the person typed, and the server prepends the excerpt when
// it composes the turn (promptWithTopicMentions).
import { resolveMentions } from "./room-mentions.ts";

/** One @-mentioned conversation: the thread and the title the person saw. */
export interface TopicMention {
  threadId: string;
  title: string;
}

/** A mentioned conversation's context, resolved on the server. */
export interface TopicMentionContext {
  title: string;
  excerpt: string;
}

export const TOPIC_MENTIONS_MAX = 3;
export const TOPIC_MENTION_MESSAGES = 8;
export const TOPIC_MENTION_EXCERPT_CHARS = 1500;

const THREAD_ID = /^[\w-]{1,128}$/;

/** The `topicMentions` a send carries: undefined when absent, null when it is not a short list of threads with titles. */
export function parseTopicMentions(value: unknown): TopicMention[] | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.length > TOPIC_MENTIONS_MAX) return null;
  const mentions: TopicMention[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) return null;
    const { threadId, title } = entry as { threadId?: unknown; title?: unknown };
    if (typeof threadId !== "string" || !THREAD_ID.test(threadId)) return null;
    if (typeof title !== "string" || !title.trim() || title.length > 200) return null;
    mentions.push({ threadId, title: title.trim() });
  }
  const seen = new Set<string>();
  return mentions.filter((mention) => {
    if (seen.has(mention.threadId)) return false;
    seen.add(mention.threadId);
    return true;
  });
}

/** A pick never adds a topic whose title the text does not @-tag; it only says which thread of a shared title was meant. */
export function resolveTopicMentions(text: string, topics: readonly TopicMention[]): TopicMention[] {
  if (!topics.length) return [];
  const peers = topics.map((topic) => ({ id: topic.threadId, name: topic.title }));
  return resolveMentions(text, peers, topics.map((topic) => topic.threadId)).bots
    .map((peer) => ({ threadId: peer.id!, title: peer.name }));
}

export function topicMentionContextBlock(title: string, excerpt: string): string {
  return `<topic-context title="${title.replaceAll("\"", "")}">\n${excerpt}\n</topic-context>`;
}

/** The provider text for a user turn sent with mentioned conversations: each
 * excerpt first, so even an unfinished code fence in the person's words
 * cannot swallow it. */
export function promptWithTopicMentions(text: string, contexts: readonly TopicMentionContext[] | undefined): string {
  if (!contexts?.length) return text;
  const blocks = contexts.map((context) => topicMentionContextBlock(context.title, context.excerpt)).join("\n\n");
  return `${blocks}\n\n${text}`;
}
