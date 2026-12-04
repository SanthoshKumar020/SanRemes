import { describe, expect, it, vi } from "vitest";

import { reflectDraft, shouldReflect } from "./reflection.ts";

describe("reflectDraft", () => {
  it("returns the draft unchanged when disabled", async () => {
    const critique = vi.fn();
    const rewrite = vi.fn();
    const result = await reflectDraft({ draft: "hello", criteria: ["clear"], enabled: false, critique, rewrite });
    expect(result).toEqual({ output: "hello", rewritten: false, issues: [] });
    expect(critique).not.toHaveBeenCalled();
    expect(rewrite).not.toHaveBeenCalled();
  });

  it("returns the draft unchanged when the critique finds nothing", async () => {
    const result = await reflectDraft({
      draft: "hello",
      criteria: ["clear"],
      enabled: true,
      critique: () => ({ issues: [] }),
      rewrite: async () => "rewritten",
    });
    expect(result).toEqual({ output: "hello", rewritten: false, issues: [] });
  });

  it("rewrites exactly once when the critique finds issues", async () => {
    const critique = vi.fn(() => ({ issues: ["too vague"] }));
    const rewrite = vi.fn(async (draft: string) => `${draft} (clearer)`);
    const result = await reflectDraft({ draft: "hello", criteria: ["clear"], enabled: true, critique, rewrite });
    expect(result).toEqual({ output: "hello (clearer)", rewritten: true, issues: ["too vague"] });
    expect(critique).toHaveBeenCalledTimes(1);
    expect(rewrite).toHaveBeenCalledTimes(1);
    expect(rewrite).toHaveBeenCalledWith("hello", { issues: ["too vague"] });
  });
});

describe("shouldReflect", () => {
  it("allows code and applications but not plain messages", () => {
    expect(shouldReflect("code")).toBe(true);
    expect(shouldReflect("application")).toBe(true);
    expect(shouldReflect("message")).toBe(false);
    expect(shouldReflect("note")).toBe(false);
  });

  it("allows any path when the caller opts in", () => {
    expect(shouldReflect("message", { always: true })).toBe(true);
  });
});
