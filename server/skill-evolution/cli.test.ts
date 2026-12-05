import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { applyGepaProposal, dispatchGepaCli, parseGepaArgs, rejectGepaProposal, runGepaCli } from "./cli.ts";
import { loadProposalLog } from "./proposals.ts";
import { EVALUATOR_PROMPT_BASELINE, EVALUATOR_PROMPT_TASKS } from "./tasks.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "gepa-cli-"));
  dirs.push(dir);
  const target = join(dir, "prompt.txt");
  writeFileSync(target, EVALUATOR_PROMPT_BASELINE, "utf8");
  return { dir, target, sim: join(dir, "sim.json"), proposals: join(dir, "proposals.json") };
}

describe("parseGepaArgs", () => {
  it("parses a run invocation", () => {
    const args = parseGepaArgs(["--target", "t.txt", "--sim", "s.json", "--proposals", "p.json", "--rounds", "2"]);
    expect(args).toEqual({
      target: "t.txt",
      sim: "s.json",
      proposals: "p.json",
      maxRounds: 2,
      candidatesPerRound: undefined,
      apply: undefined,
      reject: undefined,
    });
  });

  it("requires --target, --sim and --proposals", () => {
    expect(() => parseGepaArgs(["--target", "t.txt"])).toThrow("--target, --sim and --proposals are all required");
  });

  it("rejects unknown flags and --apply with --reject", () => {
    expect(() => parseGepaArgs(["--target", "t", "--sim", "s", "--proposals", "p", "--bogus", "1"])).toThrow(
      'unknown flag "--bogus"',
    );
    expect(() =>
      parseGepaArgs(["--target", "t", "--sim", "s", "--proposals", "p", "--apply", "GEPA-1", "--reject", "GEPA-2"]),
    ).toThrow("not both");
  });

  it("rejects a non-integer --rounds", () => {
    expect(() => parseGepaArgs(["--target", "t", "--sim", "s", "--proposals", "p", "--rounds", "two"])).toThrow(
      "must be a whole number",
    );
  });
});

describe("runGepaCli", () => {
  it("runs the loop, records the proposal, and never touches the target file", async () => {
    const { target, sim, proposals } = setup();
    const report = await runGepaCli({ target, sim, proposals });
    expect(report).toContain("Baseline: 0/6");
    expect(report).toContain("Round 2: 3/6");
    expect(report).toContain("proposed as GEPA-1");
    expect(report).toContain("Nothing was applied");
    expect(readFileSync(target, "utf8")).toBe(EVALUATOR_PROMPT_BASELINE);
    const log = loadProposalLog(proposals);
    expect(log?.proposals).toHaveLength(1);
    expect(log?.proposals[0].status).toBe("proposed");
    expect(log?.proposals[0].winnerPassed).toBe(3);
    const simText = readFileSync(sim, "utf8");
    expect(simText).toContain("GEPA evaluator-prompt");
  });

  it("reports no improvement when the target already scores perfectly", async () => {
    const { target, sim, proposals } = setup();
    const full = [EVALUATOR_PROMPT_BASELINE, ...EVALUATOR_PROMPT_TASKS.map((task) => task.element)].join(" ");
    writeFileSync(target, full, "utf8");
    const report = await runGepaCli({ target, sim, proposals });
    expect(report).toContain("Baseline: 6/6");
    expect(report).toContain("No round beat the baseline");
  });

  it("throws on an empty target file", async () => {
    const { target, sim, proposals } = setup();
    writeFileSync(target, "   ", "utf8");
    await expect(runGepaCli({ target, sim, proposals })).rejects.toThrow("is empty");
  });
});

describe("applyGepaProposal / rejectGepaProposal", () => {
  it("applies a proposal: writes the winner, keeps a backup, marks it applied", async () => {
    const { target, sim, proposals } = setup();
    await runGepaCli({ target, sim, proposals });
    const report = applyGepaProposal({ target, sim, proposals, apply: "GEPA-1" });
    expect(report).toContain("Applied GEPA-1");
    expect(report).toContain("0/6 -> 3/6");
    expect(readFileSync(target, "utf8")).toContain(EVALUATOR_PROMPT_TASKS[0].element);
    expect(existsSync(`${target}.gepa-bak`)).toBe(true);
    expect(readFileSync(`${target}.gepa-bak`, "utf8")).toBe(EVALUATOR_PROMPT_BASELINE);
    expect(loadProposalLog(proposals)?.proposals[0].status).toBe("applied");
    expect(() => applyGepaProposal({ target, sim, proposals, apply: "GEPA-1" })).toThrow("not proposed");
  });

  it("refuses to apply when the target file changed since the proposal", async () => {
    const { target, sim, proposals } = setup();
    await runGepaCli({ target, sim, proposals });
    writeFileSync(target, "someone edited this by hand", "utf8");
    expect(() => applyGepaProposal({ target, sim, proposals, apply: "GEPA-1" })).toThrow("no longer matches");
    expect(readFileSync(target, "utf8")).toBe("someone edited this by hand");
  });

  it("refuses to apply a proposal built for a different target file", async () => {
    const { target, sim, proposals, dir } = setup();
    await runGepaCli({ target, sim, proposals });
    const other = join(dir, "other.txt");
    writeFileSync(other, EVALUATOR_PROMPT_BASELINE, "utf8");
    expect(() => applyGepaProposal({ target: other, sim, proposals, apply: "GEPA-1" })).toThrow("targets");
  });

  it("rejects a proposal and never lets it be applied", async () => {
    const { target, sim, proposals } = setup();
    await runGepaCli({ target, sim, proposals });
    const report = rejectGepaProposal({ target, sim, proposals, reject: "GEPA-1" });
    expect(report).toContain("Rejected GEPA-1");
    expect(loadProposalLog(proposals)?.proposals[0].status).toBe("rejected");
    expect(() => applyGepaProposal({ target, sim, proposals, apply: "GEPA-1" })).toThrow("not proposed");
  });

  it("dispatches run, apply and reject from parsed args", async () => {
    const { target, sim, proposals } = setup();
    const runReport = await dispatchGepaCli(parseGepaArgs(["--target", target, "--sim", sim, "--proposals", proposals]));
    expect(runReport).toContain("proposed as GEPA-1");
    const applyReport = await dispatchGepaCli(
      parseGepaArgs(["--target", target, "--sim", sim, "--proposals", proposals, "--apply", "GEPA-1"]),
    );
    expect(applyReport).toContain("Applied GEPA-1");
  });
});
