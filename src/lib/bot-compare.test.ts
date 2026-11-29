import { describe, expect, it } from "vitest";

import { compareProblem, compareSides, latestReplyAfter } from "./bot-compare";
import type { Bot } from "@/state/store";

const BOT = (id: string, messages: Bot["messages"]): Bot => ({ id, name: id, messages }) as unknown as Bot;

describe("bot comparison", () => {
  it("picks each bot's latest reply after the shared task was sent", () => {
    const sides = compareSides([
      BOT("a", [
        { id: "m1", role: "bot", kind: "text", text: "old", at: 90 },
        { id: "m2", role: "bot", kind: "text", text: "first", at: 110 },
        { id: "m3", role: "bot", kind: "text", text: "latest", at: 130 },
      ]),
      BOT("b", [{ id: "m4", role: "bot", kind: "text", text: "old", at: 90 }]),
    ], 100);
    expect(sides[0]?.status).toBe("answered");
    expect(sides[0]?.reply?.text).toBe("latest");
    expect(sides[1]?.status).toBe("waiting");
    expect(sides[1]?.reply).toBeNull();
    expect(latestReplyAfter(BOT("a", []), 100)).toBeNull();
  });

  it("rejects a blank task and the same bot twice", () => {
    expect(compareProblem("a", "a", "hello")).toBe("sameBot");
    expect(compareProblem("a", "b", "   ")).toBe("blankTask");
    expect(compareProblem("a", "b", "hello")).toBeNull();
  });
});
