import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { collectRagDocuments, MAX_RAG_DOCUMENTS, type RagDocument } from "./rag-sources.ts";
import { RunJournalStore } from "./run-journals.ts";
import { ensureWorkspace, workspaceDir, writeMemoryFile, writeMemoryTopic } from "./workspace.ts";
import type { RunJournal } from "../shared/run-journals.ts";

let counter = 0;
const freshBot = () => `rag-bot-${process.pid}-${counter++}`;

function doc(source: string, text: string, kind: RagDocument["kind"] = "memory"): RagDocument {
  return { source, kind, title: source, text };
}

describe("collectRagDocuments with override readers", () => {
  it("concatenates sources in order and caps the corpus", () => {
    const many = Array.from({ length: MAX_RAG_DOCUMENTS + 10 }, (_, i) => doc(`memory/topic-${i}.md`, `Note ${i}.`));
    const docs = collectRagDocuments("bot", {
      memoryFiles: () => many,
      notes: () => [doc("notes.json", "Never reached.")],
    });
    expect(docs).toHaveLength(MAX_RAG_DOCUMENTS);
    expect(docs[0]!.source).toBe("memory/topic-0.md");
  });

  it("a failing reader never fails the collection", () => {
    const docs = collectRagDocuments("bot", {
      memoryFiles: () => {
        throw new Error("disk gone");
      },
      notes: () => [doc("memory/notes.json · about/acme", "Acme pays monthly.", "note")],
    });
    expect(docs).toHaveLength(1);
    expect(docs[0]!.kind).toBe("note");
  });

  it("collects parsed documents after the other sources", () => {
    const docs = collectRagDocuments("bot", {
      memoryFiles: () => [doc("MEMORY.md", "Memory.")],
      documents: () => [doc("document/offer-ctc.md", "Basic Pay 1,80,000.", "document")],
    });
    expect(docs).toHaveLength(2);
    expect(docs[1]!.kind).toBe("document");
    expect(docs[1]!.text).toContain("Basic Pay");
  });
});

describe("collectRagDocuments from disk", () => {
  it("reads MEMORY.md, topic files, notes.json and run journals, skipping the archive and logs", () => {
    const botId = freshBot();
    ensureWorkspace(botId);
    writeMemoryFile(botId, "- 2026-12-01 · Acme pays monthly.\n\n- 2026-11-01 · ~~old address~~ · superseded 2026-11-02\n");
    writeMemoryTopic(botId, "clients.md", "# Clients\n\nAcme invoices go to Priya.\n");
    writeMemoryTopic(botId, "archive.md", "# Archive\n\nBuried fact about Acme.\n");
    mkdirSync(join(workspaceDir(botId), "memory", "log"), { recursive: true });
    writeFileSync(join(workspaceDir(botId), "memory", "log", "2026-12-01.md"), "Log line about Acme.\n");
    writeFileSync(
      join(workspaceDir(botId), "memory", "notes.json"),
      JSON.stringify({
        version: 1,
        notes: [
          {
            path: "about/acme",
            area: "about",
            text: "Acme is the biggest client.",
            status: "stated",
            updated: "2026-12-01",
            edited: null,
            expires: null,
            sources: [{ chatId: "c", messageId: "m", quote: "Acme is the biggest client.", at: "2026-12-01" }],
          },
          {
            path: "about/expired",
            area: "about",
            text: "Expired fact about Acme.",
            status: "stated",
            updated: "2026-01-01",
            edited: null,
            expires: "2026-02-01",
            sources: [],
          },
        ],
        archive: [],
        skills: [{ name: "invoice-run", description: "Run the invoice batch.", body: "Open the ledger, run the batch, check the totals.", learned: "2026-12-01", updated: "2026-12-01", edited: null, task: null }],
      }),
    );
    const journal: RunJournal = {
      id: "journal-1",
      source: "turn",
      botId,
      threadId: "thread-1",
      title: "Monthly invoice run",
      startedAt: "2026-12-05T10:00:00.000Z",
      outcome: "completed",
      steps: [{ index: 0, at: "2026-12-05T10:00:00.000Z", tool: "Bash", label: "Ran the invoice batch", kind: "local", outcome: "ran" }],
      recordedAt: "2026-12-05T10:05:00.000Z",
    };
    new RunJournalStore().save(journal);

    const docs = collectRagDocuments(botId);
    const bySource = new Map(docs.map((entry) => [entry.source, entry]));
    expect(bySource.get("MEMORY.md")!.text).toContain("Acme pays monthly");
    expect(bySource.get("MEMORY.md")!.text).not.toContain("old address");
    expect(bySource.get("memory/clients.md")!.text).toContain("Priya");
    expect(bySource.has("memory/archive.md")).toBe(false);
    expect(bySource.has("memory/log/2026-12-01.md")).toBe(false);
    expect(bySource.get("memory/notes.json · about/acme")!.kind).toBe("note");
    expect(bySource.has("memory/notes.json · about/expired")).toBe(false);
    expect(bySource.get("memory/notes.json · skill/invoice-run")!.kind).toBe("skill");
    const journalDoc = bySource.get("run-journal/journal-1");
    expect(journalDoc!.kind).toBe("journal");
    expect(journalDoc!.text).toContain("Monthly invoice run");
    expect(journalDoc!.text).toContain("Ran the invoice batch");
    expect(journalDoc!.at).toBe(Date.parse("2026-12-05T10:00:00.000Z"));
  });

  it("reads nothing for a bot with no workspace", () => {
    const docs = collectRagDocuments(freshBot());
    expect(docs.filter((entry) => entry.kind !== "skill")).toEqual([]);
  });
});
