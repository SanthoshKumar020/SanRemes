import { describe, expect, it } from "vitest";

import { isValidToolSelector, systemFor, systemUsage, type SystemsData } from "./systems.ts";
import type { SystemRecord } from "../../shared/systems.ts";

const job: SystemRecord = {
  id: "system-job-application",
  name: "Job Application",
  description: "",
  objective: "",
  instructions: "",
  contextSources: [],
  outputFormat: { kind: "text" },
  allowedTools: [],
  version: 1,
  createdAt: 0,
  updatedAt: 0,
};

const review: SystemRecord = { ...job, id: "system-code-review", name: "Code Review" };

const data: SystemsData = {
  systems: [job, review],
  botDefaults: { "bot-1": "system-job-application", "bot-2": "system-code-review" },
  threadAttachments: { "thread-1": "system-code-review" },
};

describe("systemFor", () => {
  it("prefers a thread attachment over the bot default", () => {
    expect(systemFor("bot-1", "thread-1", data)?.id).toBe("system-code-review");
  });

  it("falls back to the bot default when the thread has no attachment", () => {
    expect(systemFor("bot-1", "thread-2", data)?.id).toBe("system-job-application");
  });

  it("returns undefined when nothing is attached", () => {
    expect(systemFor("bot-9", "thread-9", data)).toBeUndefined();
  });
});

describe("systemUsage", () => {
  it("lists the bots and threads using a System", () => {
    expect(systemUsage("system-code-review", data)).toEqual({ botIds: ["bot-2"], threadIds: ["thread-1"] });
    expect(systemUsage("system-job-application", data)).toEqual({ botIds: ["bot-1"], threadIds: [] });
  });
});

describe("isValidToolSelector", () => {
  it("accepts concrete and wildcard selectors", () => {
    expect(isValidToolSelector("native:gmail.search_emails")).toBe(true);
    expect(isValidToolSelector("native:*")).toBe(true);
    expect(isValidToolSelector("mcp:gmail:search")).toBe(true);
    expect(isValidToolSelector("mcp:gmail:*")).toBe(true);
  });

  it("rejects free text and malformed selectors", () => {
    expect(isValidToolSelector("not a selector")).toBe(false);
    expect(isValidToolSelector("gmail")).toBe(false);
    expect(isValidToolSelector("")).toBe(false);
  });
});
