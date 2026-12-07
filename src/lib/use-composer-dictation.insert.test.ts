import { describe, expect, it } from "vitest";
import { insertDictationText } from "./use-composer-dictation";

describe("insertDictationText", () => {
  it("appends at the end, exactly as before", () => {
    expect(insertDictationText("hello", 5, "world")).toEqual({ text: "hello world", caret: 11 });
    expect(insertDictationText("", 0, "hello")).toEqual({ text: "hello", caret: 5 });
    expect(insertDictationText("hello ", 6, "world")).toEqual({ text: "hello world", caret: 11 });
  });

  it("lands mid-sentence where the caret is, with a space on each side it needs", () => {
    expect(insertDictationText("hello world", 5, "brave new")).toEqual({ text: "hello brave new world", caret: 15 });
    expect(insertDictationText("hello world", 0, "say")).toEqual({ text: "say hello world", caret: 3 });
    expect(insertDictationText("hello  world", 7, "brave")).toEqual({ text: "hello  brave world", caret: 12 });
  });

  it("clamps a caret past either end", () => {
    expect(insertDictationText("hi", 99, "there")).toEqual({ text: "hi there", caret: 8 });
    expect(insertDictationText("hi", -3, "say")).toEqual({ text: "say hi", caret: 3 });
  });
});
