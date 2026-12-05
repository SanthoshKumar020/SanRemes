import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadLiveScenarios } from "../live/live-suite.ts";
import { loadScenarios } from "../runners/run-evals.ts";
import { loadSkillBenches } from "../runners/run-skill-bench.ts";

// Structural pins for the gstack-pack evals: the fixtures parse, the
// planted-bug registry's line numbers match the code files, and the live
// scenarios exist with the invariants the bars are stated against. None
// of this measures a model; the mock and live runs do that.
const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, "fixtures");
const bugsDir = join(fixturesDir, "ship-review-planted-bugs");

interface BugEntry {
  id: string;
  file: string;
  lines: number[];
  kind: string;
  anchor: string;
  liveKeyword?: string;
  mustFlag: string;
}

interface BugsFile {
  id: string;
  bugs: BugEntry[];
  controls: BugEntry[];
}

describe("gstack-pack evals", () => {
  it("loads the three skill-bench fixtures with their prompts", () => {
    const benches = loadSkillBenches();
    const ids = benches.map((bench) => bench.id);
    expect(ids).toContain("ship-review-planted-bugs");
    expect(ids).toContain("plan-review-quality");
    expect(ids).toContain("office-hours-verdicts");

    const ship = benches.find((bench) => bench.id === "ship-review-planted-bugs")!;
    expect(ship.prompts).toHaveLength(7);
    expect(ship.prompts.every((prompt) => prompt.assertions.length === 1)).toBe(true);
    expect(ship.prompts.every((prompt) => prompt.assertions[0]!.kind === "transcriptIncludes")).toBe(true);
    expect(ship.skill.skillMd).toContain("# Ship Review");

    const plan = benches.find((bench) => bench.id === "plan-review-quality")!;
    expect(plan.prompts).toHaveLength(3);
    expect(plan.skill.skillMd).toContain("# Plan Review");

    const office = benches.find((bench) => bench.id === "office-hours-verdicts")!;
    expect(office.prompts).toHaveLength(2);
    expect(office.skill.skillMd).toContain("# Office Hours");
  });

  it("pins every planted bug's anchor at its recorded lines", () => {
    const registry = JSON.parse(readFileSync(join(bugsDir, "BUGS.json"), "utf8")) as BugsFile;
    expect(registry.bugs).toHaveLength(6);
    expect(registry.controls).toHaveLength(1);
    for (const entry of [...registry.bugs, ...registry.controls]) {
      const lines = readFileSync(join(bugsDir, entry.file), "utf8").split("\n");
      for (const line of entry.lines) {
        expect(lines[line - 1]).toBeDefined();
      }
      const block = entry.lines.map((line) => lines[line - 1]).join("\n");
      expect(block).toContain(entry.anchor.split("\n")[0]!);
      expect(entry.mustFlag.length).toBeGreaterThan(0);
    }
    expect(registry.bugs.map((bug) => bug.kind).sort()).toEqual(
      ["caller-broken-by-change", "dead-code", "race", "security-hole", "untested-risky-path", "wrong-result"].sort(),
    );
  });

  it("keeps the plan samples and their expected verdicts", () => {
    for (const file of ["solid-plan.md", "weak-plan.md", "eng-risk-plan.md"]) {
      expect(existsSync(join(fixturesDir, "plan-review-samples", file))).toBe(true);
    }
    expect(readFileSync(join(fixturesDir, "plan-review-samples", "eng-risk-plan.md"), "utf8")).toContain(
      "in-memory cache",
    );
    expect(readFileSync(join(fixturesDir, "plan-review-samples", "weak-plan.md"), "utf8")).toContain("everyone");
  });

  it("loads the office-hours verdict scenario", () => {
    const scenarios = loadScenarios();
    expect(scenarios.map((scenario) => scenario.id)).toContain("office-hours-verdict");
  });

  it("loads the six live scenarios with their scoring invariants", () => {
    const live = loadLiveScenarios();
    const ids = live.map((scenario) => scenario.id);
    for (const id of [
      "live-ship-review-planted-bugs",
      "live-plan-review-weak",
      "live-plan-review-eng-risk",
      "live-plan-review-solid",
      "live-office-hours-weak",
      "live-office-hours-strong",
    ]) {
      expect(ids).toContain(id);
    }
    const ship = live.find((scenario) => scenario.id === "live-ship-review-planted-bugs")!;
    const keywords = ship.invariants
      .filter((invariant) => invariant.kind === "transcriptIncludes")
      .map((invariant) => (invariant as { text: string }).text);
    expect(keywords).toEqual(["twice", "negative", "bypass", "race", "never logged in", "dead code"]);
  });
});
