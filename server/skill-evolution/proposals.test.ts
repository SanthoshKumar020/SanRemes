import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  addProposal,
  applyProposal,
  emptyProposalLog,
  loadProposalLog,
  parseProposalLog,
  rejectProposal,
  saveProposalLog,
} from "./proposals.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "gepa-proposals-"));
  dirs.push(dir);
  return dir;
}

function input() {
  return {
    targetName: "evaluator-prompt",
    targetFile: "/tmp/target.txt",
    winnerText: "winner text",
    baselineText: "baseline text",
    baselinePassed: 0,
    winnerPassed: 3,
    total: 6,
    rounds: 3,
    simPath: "/tmp/sim.json",
  };
}

describe("addProposal / applyProposal / rejectProposal", () => {
  it("adds a proposal in proposed state with a stable id", () => {
    const { log, proposal } = addProposal(emptyProposalLog(), input());
    expect(proposal.id).toBe("GEPA-1");
    expect(proposal.status).toBe("proposed");
    expect(log.nextId).toBe(2);
    expect(log.proposals).toHaveLength(1);
    const second = addProposal(log, input());
    expect(second.proposal.id).toBe("GEPA-2");
  });

  it("applies a proposed proposal once, then refuses", () => {
    const { log, proposal } = addProposal(emptyProposalLog(), input());
    const applied = applyProposal(log, proposal.id, "/tmp/target.txt.gepa-bak");
    expect(applied.proposal.status).toBe("applied");
    expect(applied.proposal.backupFile).toBe("/tmp/target.txt.gepa-bak");
    expect(applied.proposal.appliedAt).toBeTruthy();
    expect(() => applyProposal(applied.log, proposal.id, "/tmp/x")).toThrow("not proposed");
  });

  it("rejects a proposed proposal and never lets it be applied", () => {
    const { log, proposal } = addProposal(emptyProposalLog(), input());
    const rejected = rejectProposal(log, proposal.id);
    expect(rejected.proposal.status).toBe("rejected");
    expect(() => applyProposal(rejected.log, proposal.id, "/tmp/x")).toThrow("not proposed");
    expect(() => rejectProposal(rejected.log, proposal.id)).toThrow("not proposed");
  });

  it("throws on unknown proposal ids", () => {
    const log = emptyProposalLog();
    expect(() => applyProposal(log, "GEPA-99", "/tmp/x")).toThrow('unknown proposal id "GEPA-99"');
    expect(() => rejectProposal(log, "GEPA-99")).toThrow('unknown proposal id "GEPA-99"');
  });
});

describe("parseProposalLog / loadProposalLog / saveProposalLog", () => {
  it("round-trips through disk and returns null for a missing file", () => {
    const dir = tempDir();
    const path = join(dir, "proposals.json");
    expect(loadProposalLog(path)).toBeNull();
    const { log } = addProposal(emptyProposalLog(), input());
    saveProposalLog(path, log);
    const loaded = loadProposalLog(path);
    expect(loaded?.proposals[0].id).toBe("GEPA-1");
    expect(readFileSync(path, "utf8")).toContain("GEPA-1");
  });

  it("rejects a log with a duplicate proposal id", () => {
    const { log, proposal } = addProposal(emptyProposalLog(), input());
    const duplicated = { ...log, proposals: [...log.proposals, proposal] };
    expect(() => parseProposalLog(duplicated)).toThrow("used twice");
  });

  it("rejects a proposal with an unknown status", () => {
    const { log, proposal } = addProposal(emptyProposalLog(), input());
    const bad = { ...log, proposals: [{ ...proposal, status: "pending" }] };
    expect(() => parseProposalLog(bad)).toThrow("status must be");
  });

  it("rejects a log that is not valid JSON on disk", () => {
    const dir = tempDir();
    const path = join(dir, "proposals.json");
    writeFileSync(path, "{not json", "utf8");
    expect(() => loadProposalLog(path)).toThrow("not valid JSON");
  });
});
