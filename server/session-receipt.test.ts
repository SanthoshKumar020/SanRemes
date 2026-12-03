import { describe, expect, it } from "vitest";
import { rangeReceipt, sessionReceipt, taskReceipt, toolCallsFromActivity } from "./session-receipt.ts";
import type { Task } from "../shared/tasks.ts";

const task = (patch: Partial<Task> = {}): Task => ({
  id: "t1", title: "Fix the login", goal: "Make login work again", assigneeBotId: "b1",
  state: "running", lockedBy: "b1", lockedAt: 1000,
  approvedTests: ["login works", "logout works"],
  testResults: { "login works": "pass", "old test": "pass" },
  history: [
    { at: 1000, result: "claimed", botId: "b1" },
    { at: 2000, result: "started", botId: "b1" },
  ],
  createdAt: 1000, updatedAt: 2000, ...patch,
});

describe("sessionReceipt", () => {
  it("lists every tool call in order with its outcome", () => {
    const html = sessionReceipt({
      title: "Fix the login", asked: "Fix the login", outcome: "Done",
      toolCalls: [
        { at: "2026-12-03T10:00:00Z", tool: "Read", label: "Read a file", outcome: "ran" },
        { at: "2026-12-03T10:01:00Z", tool: "Edit", label: "Edited a file", outcome: "failed", summary: "No such file" },
      ],
    });
    expect(html).toContain("Fix the login");
    expect(html).toContain("Tool calls (2)");
    expect(html.indexOf("Read")).toBeLessThan(html.indexOf("Edit"));
    expect(html).toContain("No such file");
    expect(html).toContain("Done");
  });
  it("says so when no tool calls were recorded", () => {
    expect(sessionReceipt({ title: "Empty", toolCalls: [] })).toContain("No tool calls were recorded");
  });
  it("escapes markup in the ask and in tool summaries", () => {
    const html = sessionReceipt({ title: "<b>bold</b>", asked: "<script>alert(1)</script>", toolCalls: [] });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<b>bold</b>");
  });
  it("needs no external assets", () => {
    const html = sessionReceipt({ title: "Offline", toolCalls: [] });
    expect(html).not.toMatch(/src=|href=|@import|url\(/);
  });
});

describe("taskReceipt", () => {
  it("shows the goal, the tests, and the held state", () => {
    const html = taskReceipt(task());
    expect(html).toContain("Make login work again");
    expect(html).toContain("login works");
    expect(html).toContain("Passed");
    expect(html).toContain("logout works");
    expect(html).toContain("Not run yet");
    expect(html).toContain("Held: 1 approved test still to pass");
  });
  it("flags results for tests that are no longer approved", () => {
    expect(taskReceipt(task())).toContain("Results for tests no longer approved");
  });
  it("lists the history in order", () => {
    const html = taskReceipt(task());
    expect(html).toContain("claimed");
    expect(html.indexOf("claimed")).toBeLessThan(html.indexOf("started"));
  });
  it("says done when the task is done", () => {
    expect(taskReceipt(task({ state: "done" }))).toContain("Outcome: Done");
  });
});

describe("rangeReceipt", () => {
  it("totals the range and lists each day", () => {
    const html = rangeReceipt({
      from: "2026-12-01", to: "2026-12-03",
      groups: [{ key: "day:2026-12-01", label: "2026-12-01", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, estimatedUsd: null, unpriced: 0, billableUsd: null }],
      total: { key: "total", label: "total", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, estimatedUsd: null, unpriced: 0, billableUsd: null },
    });
    expect(html).toContain("2026-12-01");
    expect(html).toContain("$0.02");
    expect(html).toContain("Turns");
  });
  it("says so for an empty range", () => {
    const html = rangeReceipt({
      from: "2026-12-01", to: "2026-12-01", groups: [],
      total: { key: "total", label: "total", turns: 0, input: 0, output: 0, cachedInput: 0, costUsd: null, estimatedUsd: null, unpriced: 0, billableUsd: null },
    });
    expect(html).toContain("No usage was recorded in this range.");
    expect(html).toContain("Not priced");
  });
});

describe("toolCallsFromActivity", () => {
  it("orders oldest first and keeps summaries", () => {
    const calls = toolCallsFromActivity([
      { at: "2026-12-03T10:01:00Z", threadId: "th", tool: "Edit", app: null, label: "Edited a file", outcome: "failed" },
      { at: "2026-12-03T10:00:00Z", threadId: "th", tool: "Read", app: null, label: "Read a file", outcome: "ran", summary: "index.html" },
    ]);
    expect(calls.map((call) => call.tool)).toEqual(["Read", "Edit"]);
    expect(calls[0]?.summary).toBe("index.html");
  });
});
