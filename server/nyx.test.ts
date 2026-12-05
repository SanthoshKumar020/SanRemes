import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createNyxStore, extractNyxFacts } from "./nyx.ts";

let dir = "";
let file = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nyx-test-"));
  file = join(dir, "nyx.json");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("nyx extraction", () => {
  it("pulls a preference out of a sentence, deterministically", () => {
    const facts = extractNyxFacts("I prefer morning standups over evening ones.", "turn:1", 1000);
    expect(facts).toEqual([{ id: expect.any(String), subject: "preferences", predicate: "prefers", value: "morning standups over evening ones", source: "turn:1", capturedAt: 1000, superseded: false }]);
  });

  it("pulls decisions, commitments and identity facts", () => {
    const facts = extractNyxFacts("We decided to ship on Friday. I will write the release notes by Monday. My city is Vaniyambadi.", "turn:2", 2000);
    expect(facts.map((fact) => [fact.subject, fact.predicate, fact.value])).toEqual([
      ["decisions", "decided", "ship on Friday"],
      ["commitments", "will", "write the release notes by Monday"],
      ["city", "is", "Vaniyambadi"],
    ]);
  });

  it("extracts nothing from plain chatter", () => {
    expect(extractNyxFacts("The build is green and the tests pass.", "turn:3", 3000)).toEqual([]);
    expect(extractNyxFacts("", "turn:3", 3000)).toEqual([]);
  });

  it("extracts the same facts from the same text every time", () => {
    const text = "I like dark mode. I will review the PR tomorrow.";
    expect(extractNyxFacts(text, "a", 1).map((fact) => fact.value)).toEqual(extractNyxFacts(text, "b", 1).map((fact) => fact.value));
  });
});

describe("createNyxStore", () => {
  it("supersedes an older fact with the same subject and predicate", () => {
    const store = createNyxStore({ filePath: file });
    store.capture("My city is Vaniyambadi.", "turn:1");
    store.capture("My city is Bengaluru.", "turn:2");
    expect(store.facts()).toHaveLength(1);
    expect(store.facts()[0]?.value).toBe("Bengaluru");
    expect(store.allFacts()).toHaveLength(2);
    expect(store.allFacts()[0]?.superseded).toBe(true);
  });

  it("retrieves by subject and by plain token search", () => {
    const store = createNyxStore({ filePath: file });
    store.capture("I prefer morning standups. We decided to ship on Friday.", "turn:1");
    expect(store.bySubject("preferences")).toHaveLength(1);
    expect(store.search("ship friday")).toHaveLength(1);
    expect(store.search("ship monday")).toHaveLength(0);
    expect(store.search("")).toHaveLength(0);
  });

  it("round-trips through the file, and reports a corrupt file instead of throwing", () => {
    const store = createNyxStore({ filePath: file });
    store.capture("I prefer morning standups.", "turn:1");
    store.save();
    const reloaded = createNyxStore({ filePath: file });
    reloaded.load();
    expect(reloaded.loadError()).toBeNull();
    expect(reloaded.facts().map((fact) => fact.value)).toEqual(["morning standups"]);

    writeFileSync(file, "{not json");
    const broken = createNyxStore({ filePath: file });
    broken.load();
    expect(broken.facts()).toEqual([]);
    expect(broken.loadError()).toContain("JSON");
  });

  it("loads empty when the file does not exist yet", () => {
    const store = createNyxStore({ filePath: file });
    store.load();
    expect(store.facts()).toEqual([]);
    expect(store.loadError()).toBeNull();
  });
});
