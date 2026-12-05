import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Task } from "../../shared/tasks";

const { ShowYourWork } = await import("./ShowYourWork");

const task = (patch: Partial<Task> = {}): Task => ({
  id: "t1", title: "Fix the login", goal: "Make login work again", assigneeBotId: "b1",
  state: "running", lockedBy: "b1", lockedAt: 1000,
  approvedTests: ["login works", "logout works"],
  testResults: { "login works": "pass" },
  history: [], createdAt: 1000, updatedAt: 2000, ...patch,
});

describe("ShowYourWork", () => {
  it("shows each criterion with its result and the held count", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(ShowYourWork, { tasks: [task()] }));
    expect(html).toContain("Fix the login");
    expect(html).toContain("login works");
    expect(html).toContain("Passed");
    expect(html).toContain("logout works");
    expect(html).toContain("Not run yet");
    expect(html).toContain("Held by 1 test");
    expect(html).toContain("/api/receipts/task/t1");
  });

  it("says so when no task carries any evidence", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(ShowYourWork, { tasks: [task({ approvedTests: [], testResults: {} })] }));
    expect(html).toContain("No acceptance criteria to show yet.");
  });

  it("flags a result for a test nobody approved any more", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(ShowYourWork, {
      tasks: [task({ testResults: { "login works": "pass", "old test": "pass" } })],
    }));
    expect(html).toContain("old test");
    expect(html).toContain("Stale");
  });
});
