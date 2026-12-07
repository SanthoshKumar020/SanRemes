import { describe, expect, it } from "vitest";

import { DEFAULT_BEHAVIOUR_PROMPT } from "./default-behaviour.ts";
import { buildSystemPrompt } from "./system-prompt.ts";

const KARPATHY_HEADINGS = ["Think Before Coding", "Simplicity First", "Surgical Changes", "Goal-Driven Execution"];

const OUTPUT_RULES = [
  "Lead with the next action",
  "Number multi-step tasks",
  "End with one concrete next step",
  "Suppress tangents",
  "Restate state every turn",
  "Give specific time estimates",
  "Make completed work visible",
  "Matter-of-fact tone for errors",
  "Cap lists to 5 items",
  "No preamble, no recap, no closing pleasantries",
  "Write first, then adapt",
  "Switch source after two empty searches",
];

describe("DEFAULT_BEHAVIOUR_PROMPT", () => {
  it("carries the four working rules by their headings", () => {
    for (const heading of KARPATHY_HEADINGS) {
      expect(DEFAULT_BEHAVIOUR_PROMPT).toContain(heading);
    }
  });

  it("states a checkable goal first and loops until it passes", () => {
    expect(DEFAULT_BEHAVIOUR_PROMPT).toContain("say what will prove the work is done");
    expect(DEFAULT_BEHAVIOUR_PROMPT).toContain("keep going until that check passes");
  });

  it("carries all twelve output rules, numbered in order", () => {
    OUTPUT_RULES.forEach((rule, index) => {
      expect(DEFAULT_BEHAVIOUR_PROMPT).toContain(`${index + 1}. ${rule}`);
    });
  });

  it("caps lists at five and bans preamble, recap and closers", () => {
    expect(DEFAULT_BEHAVIOUR_PROMPT).toContain("Cap lists to 5 items");
    expect(DEFAULT_BEHAVIOUR_PROMPT).toContain("No preamble, no recap, no closing pleasantries");
    expect(DEFAULT_BEHAVIOUR_PROMPT).toContain("\"Great question\"");
    expect(DEFAULT_BEHAVIOUR_PROMPT).toContain("\"Hope this helps\"");
  });
});

describe("buildSystemPrompt", () => {
  it("gives every bot the behaviour preamble in the stable half, right before how to reply", () => {
    for (const replyStyle of ["default", "conversational"] as const) {
      const built = buildSystemPrompt("You are Kiwi.", "", [{ id: "memory", label: "Memory", text: " Memory." }], undefined, { replyStyle });
      const section = built.sections.find((entry) => entry.id === "default-behaviour");
      expect(section?.text).toBe(DEFAULT_BEHAVIOUR_PROMPT);
      expect(section?.bytes).toBe(Buffer.byteLength(DEFAULT_BEHAVIOUR_PROMPT, "utf8"));
      expect(built.sections.map((entry) => entry.id)).toEqual(replyStyle === "conversational"
        ? ["persona", "reply-style", "memory", "default-behaviour", "reply-habits"]
        : ["persona", "memory", "default-behaviour", "reply-habits"]);
      expect(built.stable).toContain(DEFAULT_BEHAVIOUR_PROMPT);
      expect(built.volatile).not.toContain(DEFAULT_BEHAVIOUR_PROMPT);
      expect(built.text).toContain(DEFAULT_BEHAVIOUR_PROMPT);
      expect(built.stable.indexOf(DEFAULT_BEHAVIOUR_PROMPT)).toBeLessThan(built.stable.indexOf("How you talk with the person"));
    }
  });
});
