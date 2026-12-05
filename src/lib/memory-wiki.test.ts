import { describe, expect, it } from "vitest";
import { buildMemoryWiki, filterMemoryWikiFacts, type MemoryWikiFact } from "./memory-wiki.ts";

const facts: MemoryWikiFact[] = [
  { id: "a", subject: "city", predicate: "is", value: "Vaniyambadi", source: "turn:1", capturedAt: Date.parse("2026-12-01T10:00:00Z") },
  { id: "b", subject: "preferences", predicate: "prefers", value: "morning standups", source: "turn:2", capturedAt: Date.parse("2026-12-02T09:00:00Z") },
  { id: "c", subject: "preferences", predicate: "likes", value: "dark mode", source: "turn:3", capturedAt: Date.parse("2026-12-02T11:00:00Z") },
];

describe("buildMemoryWiki", () => {
  it("groups facts into subject pages, newest first", () => {
    const wiki = buildMemoryWiki(facts);
    expect(wiki.subjects.map((subject) => subject.name)).toEqual(["city", "preferences"]);
    expect(wiki.subjects[1]?.facts.map((fact) => fact.value)).toEqual(["dark mode", "morning standups"]);
  });

  it("groups facts into daily logs, newest day first", () => {
    const wiki = buildMemoryWiki(facts);
    expect(wiki.days.map((day) => day.date)).toEqual(["2026-12-02", "2026-12-01"]);
    expect(wiki.days[0]?.facts).toHaveLength(2);
  });

  it("groups nothing into empty pages", () => {
    expect(buildMemoryWiki([])).toEqual({ subjects: [], days: [] });
  });
});

describe("filterMemoryWikiFacts", () => {
  it("keeps only facts matching every token", () => {
    expect(filterMemoryWikiFacts(facts, "morning standups")).toHaveLength(1);
    expect(filterMemoryWikiFacts(facts, "preferences dark")).toHaveLength(1);
    expect(filterMemoryWikiFacts(facts, "preferences friday")).toHaveLength(0);
    expect(filterMemoryWikiFacts(facts, "")).toHaveLength(3);
  });
});
