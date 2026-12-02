import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { Message } from "./store.ts";
import { workspaceDir } from "./workspace.ts";
import {
  SUMMARY_KEEP_TAIL,
  SUMMARY_MAX_CHARS,
  SUMMARY_MAX_ITEMS,
  SUMMARY_MIN_MESSAGES,
  SUMMARY_MIN_NEW,
  buildSummaryContent,
  coveredMessageIds,
  ensureThreadSummary,
  parseSummary,
  readSummary,
  renderSummary,
  resolveSummaryPath,
  summaryBlock,
  type ThreadSummary,
} from "./memory-summaries.ts";

let counter = 0;
const freshBot = () => `summary-bot-${process.pid}-${counter++}`;
const threadId = "thread-1";

const line = (id: string, role: "user" | "bot", text: string): Message => ({
  id, at: 1, role, kind: "text", text,
});

const thread = (count: number, start = 1): Message[] =>
  Array.from({ length: count }, (_, i) => line(`m${start + i}`, i % 2 === 0 ? "user" : "bot", `message ${start + i} about pipelines`));

describe("parseSummary / renderSummary", () => {
  const summary: ThreadSummary = {
    version: 2, coveredFrom: "m1", coveredTo: "m40", itemCount: 40,
    updatedAt: "2026-12-03T01:00:00.000Z", content: "User: hello\nAssistant: hi",
  };

  it("round-trips version, cursors, count and content", () => {
    expect(parseSummary(renderSummary(summary))).toEqual(summary);
  });

  it("rejects a file without headers, with a bad version, or with no content", () => {
    expect(parseSummary("no headers here")).toBeNull();
    expect(parseSummary(renderSummary({ ...summary, version: 0 }))).toBeNull();
    expect(parseSummary(renderSummary({ ...summary, content: "" }))).toBeNull();
    expect(parseSummary(renderSummary(summary).replace("covered_to: m40", "covered_to: "))).toBeNull();
  });

  it("caps content at SUMMARY_MAX_CHARS on parse", () => {
    const parsed = parseSummary(renderSummary({ ...summary, content: "x".repeat(SUMMARY_MAX_CHARS + 100) }));
    expect(parsed?.content).toHaveLength(SUMMARY_MAX_CHARS);
  });
});

describe("buildSummaryContent", () => {
  it("keeps the newest items, one line each, in thread order", () => {
    const content = buildSummaryContent(thread(30));
    const lines = content.split("\n");
    expect(lines).toHaveLength(24);
    expect(lines[0]).toBe("User: message 7 about pipelines");
    expect(lines[23]).toBe("Assistant: message 30 about pipelines");
  });

  it("skips activity lines and clips long lines", () => {
    const messages: Message[] = [
      line("a", "user", "short"),
      { id: "b", at: 1, role: "bot", kind: "activity", tool: { name: "ran ls", ok: true } },
      line("c", "bot", "x".repeat(300)),
    ];
    const content = buildSummaryContent(messages);
    expect(content).toBe(`User: short\nAssistant: ${"x".repeat(240)}…`);
  });

  it("caps at SUMMARY_MAX_ITEMS", () => {
    expect(buildSummaryContent(thread(100)).split("\n")).toHaveLength(SUMMARY_MAX_ITEMS);
  });
});

describe("ensureThreadSummary", () => {
  it("does nothing for a short thread", () => {
    const botId = freshBot();
    expect(ensureThreadSummary(botId, threadId, thread(20))).toBeNull();
    expect(readSummary(botId, threadId)).toBeNull();
  });

  it("writes v1 covering all but the tail, then advances the version and cursor", () => {
    const botId = freshBot();
    const first = ensureThreadSummary(botId, threadId, thread(50), 1_000);
    expect(first?.version).toBe(1);
    expect(first?.coveredFrom).toBe("m1");
    expect(first?.coveredTo).toBe(`m${50 - SUMMARY_KEEP_TAIL}`);
    expect(first?.itemCount).toBe(50 - SUMMARY_KEEP_TAIL);
    expect(first?.updatedAt).toBe(new Date(1_000).toISOString());
    const stored = readSummary(botId, threadId);
    expect(stored).toEqual(first);
    expect(existsSync(resolveSummaryPath(botId, threadId))).toBe(true);

    const longer = [...thread(50), ...thread(20, 51)];
    const second = ensureThreadSummary(botId, threadId, longer, 2_000);
    expect(second?.version).toBe(2);
    expect(second?.coveredFrom).toBe("m1");
    expect(second?.coveredTo).toBe(`m${70 - SUMMARY_KEEP_TAIL}`);
    expect(second?.itemCount).toBe(70 - SUMMARY_KEEP_TAIL);
  });

  it("does not write a new version until enough new messages arrive", () => {
    const botId = freshBot();
    const first = ensureThreadSummary(botId, threadId, thread(50), 1_000)!;
    const slightlyLonger = [...thread(50), ...thread(SUMMARY_MIN_NEW - 1, 51)];
    expect(ensureThreadSummary(botId, threadId, slightlyLonger, 2_000)).toEqual(first);
    expect(readSummary(botId, threadId)?.version).toBe(1);
  });

  it("stores the file as Markdown under memory/summaries and redacts secrets", () => {
    const botId = freshBot();
    const messages = thread(50).map((message) =>
      message.id === "m5" ? { ...message, text: "my key is sk-live-abcdefghijklmnop" } : message);
    ensureThreadSummary(botId, threadId, messages, 1_000);
    const text = readFileSync(join(workspaceDir(botId), "memory", "summaries", `${threadId}.md`), "utf8");
    expect(text).toContain("# Thread summary");
    expect(text).not.toContain("sk-live-abcdefghijklmnop");
  });

  it("rejects a thread id that escapes the workspace", () => {
    const botId = freshBot();
    expect(() => resolveSummaryPath(botId, "../evil")).toThrow();
    expect(() => resolveSummaryPath(botId, "a/b")).toThrow();
  });
});

describe("coveredMessageIds", () => {
  it("returns the ids up to the cursor, and none when the cursor is gone", () => {
    const messages = thread(50);
    const summary = ensureThreadSummary(freshBot(), threadId, messages, 1_000)!;
    expect(coveredMessageIds(messages, summary)).toEqual(messages.slice(0, 40).map((message) => message.id));
    expect(coveredMessageIds(messages, null)).toEqual([]);
    expect(coveredMessageIds(messages, { ...summary, coveredTo: "gone" })).toEqual([]);
  });
});

describe("summaryBlock", () => {
  it("names the version, count and cursor", () => {
    const summary: ThreadSummary = {
      version: 3, coveredFrom: "m1", coveredTo: "m90", itemCount: 90,
      updatedAt: "2026-12-03T01:00:00.000Z", content: "User: hello",
    };
    expect(summaryBlock(summary)).toContain("summary v3, covering 90 messages up to m90");
    expect(summaryBlock(summary)).toContain("User: hello");
  });
});

describe("SUMMARY_MIN_MESSAGES", () => {
  it("is 40: threads shorter than that are carried whole", () => {
    expect(SUMMARY_MIN_MESSAGES).toBe(40);
  });
});
