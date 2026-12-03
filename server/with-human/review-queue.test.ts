import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { decideReview, enqueueReview, listReviews } from "./review-queue.ts";

function dir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-review-queue-"));
}

const input = {
  kind: "tool-ask" as const,
  botId: "bot-1",
  botName: "Scout",
  threadId: "thread-1",
  tool: "vm_exec",
  args: { command: "echo hi" },
  rule: "governance.class.shell.ask",
  reason: "The scope manifest asks a person about shell tools.",
};

describe("review queue", () => {
  it("files a waiting call and lists it pending first", () => {
    const dataDir = dir();
    const filed = enqueueReview(input, dataDir);
    expect(filed).not.toBeNull();
    expect(filed!.decision).toBeNull();
    expect(filed!.summary).toContain("vm_exec");
    expect(filed!.summary).toContain("echo hi");
    const listed = listReviews(dataDir);
    expect(listed).toHaveLength(1);
    expect(listed[0]!.id).toBe(filed!.id);
  });

  it("files a retry of the same call once, not twice", () => {
    const dataDir = dir();
    const first = enqueueReview(input, dataDir);
    const second = enqueueReview(input, dataDir);
    expect(second!.id).toBe(first!.id);
    expect(listReviews(dataDir)).toHaveLength(1);
  });

  it("redacts a secret value out of the stored summary", () => {
    const dataDir = dir();
    const filed = enqueueReview({ ...input, tool: "request_credential", args: { token: "sk-live-1234567890" } }, dataDir);
    expect(filed!.summary).not.toContain("sk-live-1234567890");
  });

  it("records a decision once, and refuses a second one", () => {
    const dataDir = dir();
    const filed = enqueueReview(input, dataDir)!;
    const decided = decideReview(filed.id, "approved", dataDir, 1_700_000_000_000);
    expect(decided?.decision).toBe("approved");
    expect(decided?.decidedAt).toBe(1_700_000_000_000);
    expect(decideReview(filed.id, "denied", dataDir)).toBeNull();
    expect(listReviews(dataDir)[0]!.decision).toBe("approved");
  });

  it("answers null for an unknown id", () => {
    expect(decideReview("no-such-id", "denied", dir())).toBeNull();
  });

  it("survives a corrupt file by starting empty", () => {
    const dataDir = dir();
    writeFileSync(join(dataDir, "review-queue.json"), "{not json");
    expect(listReviews(dataDir)).toEqual([]);
    expect(enqueueReview(input, dataDir)).not.toBeNull();
  });
});
