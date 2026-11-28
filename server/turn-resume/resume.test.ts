import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { dismissStalledTurn, listStalledTurns, recordStalledTurn, resumePrompt, takeStalledTurn, type StalledTurn } from "./resume.ts";

function stalled(over: Partial<StalledTurn> = {}): StalledTurn {
  return {
    threadId: "thread-1",
    botId: "bot-1",
    userText: "Summarize the inbox.",
    stalledAt: "2026-11-29T02:30:00.000Z",
    silentMs: 20 * 60_000,
    reason: "silent",
    ...over,
  };
}

describe("recordStalledTurn", () => {
  it("records and lists a stalled turn", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    expect(recordStalledTurn(dataDir, stalled())).toBe(true);
    expect(listStalledTurns(dataDir)).toEqual([stalled()]);
  });

  it("replaces an earlier stall in the same thread", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    recordStalledTurn(dataDir, stalled());
    recordStalledTurn(dataDir, stalled({ userText: "Try again, shorter.", silentMs: 5 * 60_000 }));
    const listed = listStalledTurns(dataDir);
    expect(listed.length).toBe(1);
    expect(listed[0]?.userText).toBe("Try again, shorter.");
  });

  it("refuses an empty request and caps long ones", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    expect(recordStalledTurn(dataDir, stalled({ userText: "   " }))).toBe(false);
    expect(listStalledTurns(dataDir)).toEqual([]);
    recordStalledTurn(dataDir, stalled({ userText: "x".repeat(5000) }));
    expect(listStalledTurns(dataDir)[0]?.userText.length).toBe(4000);
  });

  it("tolerates a corrupt file", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    mkdirSync(join(dataDir, "turns"), { recursive: true });
    writeFileSync(join(dataDir, "turns", "stalled.json"), "not json");
    expect(listStalledTurns(dataDir)).toEqual([]);
    expect(recordStalledTurn(dataDir, stalled())).toBe(true);
  });

  it("keeps at most 50 records, oldest dropped first", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    for (let i = 0; i < 55; i++) recordStalledTurn(dataDir, stalled({ threadId: `thread-${i}` }));
    const listed = listStalledTurns(dataDir);
    expect(listed.length).toBe(50);
    expect(listed[0]?.threadId).toBe("thread-5");
    expect(existsSync(join(dataDir, "turns", "stalled.json"))).toBe(true);
    expect(JSON.parse(readFileSync(join(dataDir, "turns", "stalled.json"), "utf8")).length).toBe(50);
  });
});

describe("dismissStalledTurn and takeStalledTurn", () => {
  it("dismisses one thread and reports a missing one", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    recordStalledTurn(dataDir, stalled());
    expect(dismissStalledTurn(dataDir, "thread-2")).toBe(false);
    expect(dismissStalledTurn(dataDir, "thread-1")).toBe(true);
    expect(listStalledTurns(dataDir)).toEqual([]);
  });

  it("takes a record for resume and removes it", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-turn-resume-"));
    recordStalledTurn(dataDir, stalled());
    expect(takeStalledTurn(dataDir, "thread-1")).toEqual(stalled());
    expect(listStalledTurns(dataDir)).toEqual([]);
    expect(takeStalledTurn(dataDir, "thread-1")).toBeUndefined();
  });
});

describe("resumePrompt", () => {
  it("names the stall and repeats the original request", () => {
    const prompt = resumePrompt(stalled());
    expect(prompt).toContain("went quiet for 20 minutes");
    expect(prompt).toContain("Summarize the inbox.");
    expect(prompt).toContain("do not repeat work already done");
  });

  it("names an exited engine and a server error differently", () => {
    expect(resumePrompt(stalled({ reason: "engine-exited" }))).toContain("engine process had exited");
    expect(resumePrompt(stalled({ reason: "server-error" }))).toContain("server hit an error");
  });
});
