/** Hand-off notes between bots: creation, validation, rendering and the local store. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  HandoffStore,
  SERVER_HANDOFF_GAP,
  createHandoff,
  handoffToBotPrompt,
  handoffToMarkdown,
  isHandoffNote,
  validateHandoff,
  type HandoffNote,
} from "./sharedMemory";

function memoryStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: (key: string) => data.get(key),
    update: async (key: string, value: unknown) => { data.set(key, value); },
  };
}

const input = {
  fromBotId: "bot-a",
  fromBotName: "Scout",
  toBotId: "bot-b",
  title: "ETL handover",
  summary: "The pipeline loads orders nightly.",
  openTasks: ["Fix the dedupe step", "Add the orders test"],
  keyDecisions: ["Delta Lake over plain Parquet"],
  filesTouched: ["src/etl/orders.py"],
  threadId: "t1",
};

describe("hand-off notes", () => {
  test("create fills the lists and stamps the time; validation passes a full note", () => {
    const note = createHandoff(input, new Date("2026-11-29T10:00:00.000Z"));
    assert.equal(note.id.startsWith("handoff-"), true);
    assert.equal(note.createdAt, "2026-11-29T10:00:00.000Z");
    assert.deepEqual(note.openTasks, ["Fix the dedupe step", "Add the orders test"]);
    assert.deepEqual(validateHandoff(input), []);
    assert.equal(isHandoffNote(note), true);
  });

  test("validation names every missing part and rejects a blank sender", () => {
    assert.deepEqual(validateHandoff({ fromBotId: "", title: "", summary: "" }), [
      "A hand-off needs the bot it comes from.",
      "A hand-off needs a title.",
      "A hand-off needs a summary.",
    ]);
    assert.equal(isHandoffNote({ id: "x", fromBotId: "a" }), false);
  });

  test("markdown carries every section and the bot prompt frames it for the next bot", () => {
    const note = createHandoff(input);
    const markdown = handoffToMarkdown(note);
    assert.ok(markdown.includes("# Hand-off: ETL handover"));
    assert.ok(markdown.includes("The pipeline loads orders nightly."));
    assert.ok(markdown.includes("## Open tasks"));
    assert.ok(markdown.includes("- Fix the dedupe step"));
    assert.ok(markdown.includes("## Key decisions"));
    assert.ok(markdown.includes("## Files touched"));
    assert.ok(markdown.includes("src/etl/orders.py"));
    const prompt = handoffToBotPrompt(note);
    assert.ok(prompt.includes("picking up work from another bot"));
    assert.ok(prompt.includes(markdown));
  });

  test("the store keeps notes newest first, caps at twenty, and filters by recipient", async () => {
    const store = new HandoffStore(memoryStore());
    const notes: HandoffNote[] = [];
    for (let i = 0; i < 22; i += 1) {
      const note = createHandoff({ ...input, title: `Note ${i}`, toBotId: i % 2 === 0 ? "bot-b" : undefined }, new Date(1000 + i));
      notes.push(note);
      await store.save(note);
    }
    assert.equal(store.list().length, 20);
    assert.equal(store.list()[0]!.title, "Note 21");
    assert.ok(store.listForBot("bot-b").every((note) => !note.toBotId || note.toBotId === "bot-b"));
    assert.ok(store.listForBot("bot-b").length > 0);
    assert.ok(store.listForBot("other").every((note) => !note.toBotId));
    await store.remove(notes[21]!.id);
    assert.equal(store.list().some((note) => note.id === notes[21]!.id), false);
  });

  test("the server gap is stated, not hidden", () => {
    assert.ok(SERVER_HANDOFF_GAP.includes("No server route"));
    assert.ok(SERVER_HANDOFF_GAP.includes("read-only"));
  });
});
