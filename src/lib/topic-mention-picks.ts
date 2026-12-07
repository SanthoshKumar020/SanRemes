import { resolveTopicMentions, type TopicMention } from "../../shared/topic-mentions.ts";

const picksByDraft = new Map<string, TopicMention[]>();

/** The conversations a person chose from the @ list while writing one draft. A send carries those its text still
 * @-tags, so a tag deleted before sending never pulls a conversation in. */
export function topicMentionPicksFor(draftId: string) {
  return {
    pick(topic: TopicMention): void {
      const kept = (picksByDraft.get(draftId) ?? []).filter((one) => one.threadId !== topic.threadId);
      picksByDraft.set(draftId, [...kept, topic]);
    },
    ids(text: string): TopicMention[] {
      const picks = picksByDraft.get(draftId) ?? [];
      if (!picks.length) return [];
      return resolveTopicMentions(text, picks);
    },
    clear(): void {
      picksByDraft.delete(draftId);
    },
  };
}

/** A send that failed hands its words back to the draft, and its picked conversations with them. */
export function restoreTopicMentionPicks(draftId: string, topics: readonly TopicMention[] | undefined): void {
  if (!topics?.length) return;
  const picks = topicMentionPicksFor(draftId);
  for (const topic of topics) picks.pick(topic);
}
