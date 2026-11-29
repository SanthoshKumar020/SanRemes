/** Token meter: a chars/4 estimate (labelled as such — it is not a provider
 * count), per-message and running-total usage, and /compact over the
 * message list. Pure functions; the panel renders the meter. */

export interface MeterMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface PerMessageUsage {
  role: MeterMessage["role"];
  chars: number;
  tokensEstimate: number;
}

export interface TokenUsage {
  perMessage: PerMessageUsage[];
  totalChars: number;
  totalTokensEstimate: number;
  messageCount: number;
}

/** Chars divided by four is the usual rough token estimate for English text;
 * it undercounts code and non-English text, so every display must say
 * "estimate". */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function measureMessages(messages: readonly MeterMessage[]): TokenUsage {
  const perMessage = messages.map((entry) => ({
    role: entry.role,
    chars: entry.content.length,
    tokensEstimate: estimateTokens(entry.content),
  }));
  return {
    perMessage,
    totalChars: perMessage.reduce((sum, entry) => sum + entry.chars, 0),
    totalTokensEstimate: perMessage.reduce((sum, entry) => sum + entry.tokensEstimate, 0),
    messageCount: messages.length,
  };
}

export interface UsageMeter {
  totalTokensEstimate: number;
  budgetTokens: number;
  percentOfBudget: number;
  /** Ready to show in the panel; always says estimate. */
  label: string;
}

/** The meter against a budget (the Direct request cap is ~30,000 chars, so
 * ~7,500 tokens by the same estimate). Over budget clamps at 100%. */
export function usageMeter(usage: TokenUsage, budgetTokens: number): UsageMeter {
  const percentOfBudget = budgetTokens > 0 ? Math.min(100, Math.round((usage.totalTokensEstimate / budgetTokens) * 100)) : 0;
  return {
    totalTokensEstimate: usage.totalTokensEstimate,
    budgetTokens,
    percentOfBudget,
    label: `~${usage.totalTokensEstimate.toLocaleString("en-US")} tokens (estimate) · ${percentOfBudget}% of ~${budgetTokens.toLocaleString("en-US")} budget`,
  };
}

export interface CompactResult {
  messages: MeterMessage[];
  droppedCount: number;
  droppedTokensEstimate: number;
  /** One line the panel shows in place of what was dropped. */
  summary: string | null;
}

/** /compact: drop the oldest history turns first, keeping the system prompt
 * and the latest turns. A turn is a user message plus its assistant reply. */
export function compactMessages(
  messages: readonly MeterMessage[],
  opts: { keepLastTurns?: number } = {},
): CompactResult {
  const keepLastTurns = opts.keepLastTurns ?? 2;
  const system = messages.filter((entry) => entry.role === "system");
  const history = messages.filter((entry) => entry.role !== "system");
  const keepCount = keepLastTurns * 2;
  if (history.length <= keepCount) {
    return { messages: [...messages], droppedCount: 0, droppedTokensEstimate: 0, summary: null };
  }
  const dropped = history.slice(0, history.length - keepCount);
  const kept = history.slice(history.length - keepCount);
  const droppedTokensEstimate = dropped.reduce((sum, entry) => sum + estimateTokens(entry.content), 0);
  const summary: MeterMessage = {
    role: "system",
    content: `[Context compacted: ${dropped.length} older message(s) dropped, ~${droppedTokensEstimate} tokens (estimate). The system prompt and the latest ${keepLastTurns} turn(s) were kept.]`,
  };
  return {
    messages: [...system, summary, ...kept],
    droppedCount: dropped.length,
    droppedTokensEstimate,
    summary: summary.content,
  };
}
