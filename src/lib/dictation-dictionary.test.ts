// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import {
  applyDictationDictionary,
  formatDictationDictionary,
  parseDictationDictionary,
  readDictationDictionary,
  saveDictationDictionary,
} from "./dictation-dictionary";

afterEach(() => localStorage.clear());

describe("parseDictationDictionary", () => {
  it("reads spoken => written lines, skips blanks, comments and broken lines, last wins", () => {
    const entries = parseDictationDictionary([
      "# jargon",
      "cube cuddle => kubectl",
      "not a pair",
      "  => missing spoken",
      "missing written => ",
      "CUBE CUDDLE => kubectl",
      "",
    ].join("\n"));
    expect(entries).toEqual([{ spoken: "CUBE CUDDLE", written: "kubectl" }]);
  });
});

describe("formatDictationDictionary", () => {
  it("round-trips through parse", () => {
    const entries = [{ spoken: "cube cuddle", written: "kubectl" }, { spoken: "dot env", written: ".env" }];
    expect(parseDictationDictionary(formatDictationDictionary(entries))).toEqual(entries);
  });
});

describe("applyDictationDictionary", () => {
  it("replaces whole words case-insensitively and leaves the rest alone", () => {
    const entries = [{ spoken: "cube cuddle", written: "kubectl" }, { spoken: "redis", written: "Redis" }];
    expect(applyDictationDictionary("run cube cuddle on REDIS now", entries)).toBe("run kubectl on Redis now");
    expect(applyDictationDictionary("my rediscache stays", entries)).toBe("my rediscache stays");
  });

  it("prefers the longest spoken form and applies twice to the same effect", () => {
    const entries = [{ spoken: "new york", written: "New York" }, { spoken: "york", written: "York" }];
    const once = applyDictationDictionary("meet in new york", entries);
    expect(once).toBe("meet in New York");
    expect(applyDictationDictionary(once, entries)).toBe(once);
  });

  it("ignores entries with nothing to say or nothing to write", () => {
    expect(applyDictationDictionary("hello", [{ spoken: " ", written: "x" }, { spoken: "hello", written: "" }])).toBe("hello");
  });
});

describe("dictation dictionary storage", () => {
  it("keeps entries on this computer only", () => {
    saveDictationDictionary([{ spoken: "cube cuddle", written: "kubectl" }]);
    expect(readDictationDictionary()).toEqual([{ spoken: "cube cuddle", written: "kubectl" }]);
    saveDictationDictionary([]);
    expect(readDictationDictionary()).toEqual([]);
  });
});
