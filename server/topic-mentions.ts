import { TOPIC_MENTION_EXCERPT_CHARS, TOPIC_MENTION_MESSAGES, type TopicMention, type TopicMentionContext } from "../shared/topic-mentions.ts";

type ThreadMessage = { role: "bot" | "user"; kind: string; text?: string };

/** The context of each @-mentioned conversation, read off the bot's own
 * threads: a mention of another bot's thread, or of a thread that no
 * longer exists, contributes nothing rather than refusing the send. */
export function resolveTopicMentionContexts(deps: {
  botId: string;
  botName: string;
  mentions: readonly TopicMention[];
  taskByThread: (botId: string, threadId: string) => { title: string } | undefined;
  messagesFor: (threadId: string) => readonly ThreadMessage[];
}): TopicMentionContext[] {
  const contexts: TopicMentionContext[] = [];
  for (const mention of deps.mentions) {
    const task = deps.taskByThread(deps.botId, mention.threadId);
    if (!task) continue;
    const lines = deps.messagesFor(mention.threadId)
      .filter((message) => message.kind === "text" && message.text?.trim())
      .slice(-TOPIC_MENTION_MESSAGES)
      .map((message) => `${message.role === "user" ? "You" : deps.botName}: ${message.text!.trim().slice(0, 300)}`);
    let excerpt = "";
    for (const line of lines) {
      const next = excerpt ? `${excerpt}\n${line}` : line;
      if (next.length > TOPIC_MENTION_EXCERPT_CHARS) break;
      excerpt = next;
    }
    if (!excerpt) continue;
    contexts.push({ title: task.title || mention.title, excerpt });
  }
  return contexts;
}
