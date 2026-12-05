import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { emptySim, type SimMemory } from "./sim.ts";
import { parseSimMarkdown, renderSimMarkdown, searchSim } from "./markdown.ts";

const LEDGER: SimMemory = {
  next_id: 7,
  carried_from: "v0.1.38/copilot",
  aliases: { P6: "P5" },
  problems: [
    {
      id: "P1",
      name: "Windows paths \"break\" the fixture runner\non second thought",
      opened_round: 1,
      attempts: [
        {
          round: 1,
          sample: "fixture-runner",
          accepted: true,
          backfilled: false,
          what: "Normalize paths to posix before comparing, then check | pipes",
          files: ["server/testing/fixture.ts"],
          predicted: ["win-path-1", "win-path-2"],
          fixed: ["win-path-1"],
          missed: ["win-path-2"],
          passed: 4,
          total: 5,
          domain: "workspace/v0.1.38/copilot",
        },
        {
          round: 2,
          sample: "fixture-runner",
          accepted: true,
          backfilled: true,
          what: "Backfilled from the earlier run",
          files: [],
          predicted: [],
          fixed: [],
          missed: [],
          passed: 0,
          total: 0,
          domain: "workspace/v0.1.38/copilot",
        },
      ],
    },
    {
      id: "P2",
      name: "pipe | comma, test",
      opened_round: 2,
      attempts: [],
    },
    {
      id: "P5",
      name: "Surviving root cause",
      opened_round: 3,
      attempts: [
        {
          round: 3,
          sample: "s",
          accepted: false,
          backfilled: false,
          what: "Not chosen",
          files: ["a\\b.ts"],
          predicted: ["x"],
          fixed: [],
          missed: ["x"],
          passed: 0,
          total: 1,
          domain: "d",
        },
      ],
    },
  ],
};

describe("renderSimMarkdown", () => {
  it("renders the index, aliases and one section per problem", () => {
    const text = renderSimMarkdown(LEDGER);
    expect(text).toContain("# Self-Improvement Memory");
    expect(text).toContain('Carried from: "v0.1.38/copilot"');
    expect(text).toContain("Next problem id: P7");
    expect(text).toContain('- [P1](#p1): "Windows paths \\"break\\" the fixture runner\\non second thought"');
    expect(text).toContain('- [P2](#p2): "pipe | comma, test"');
    expect(text).toContain("- P6 → [P5](#p5)");
    expect(text).toContain("## P1");
    expect(text).toContain("## P2");
    expect(text).toContain("## P5");
    expect(text).toContain("### Attempt 1");
    expect(text).toContain("### Attempt 2");
    expect(text).toContain("Score: 4/5");
    expect(text).toContain("Score: not recorded");
  });

  it("renders an empty ledger", () => {
    const text = renderSimMarkdown(emptySim());
    expect(text).toContain("Carried from: null");
    expect(text).toContain("Next problem id: P1");
    expect(text).toContain("No problems recorded yet.");
    expect(text).not.toContain("## Aliases");
    expect(parseSimMarkdown(text)).toEqual(emptySim());
  });

  it("is deterministic", () => {
    expect(renderSimMarkdown(LEDGER)).toBe(renderSimMarkdown(LEDGER));
  });
});

describe("parseSimMarkdown", () => {
  it("round-trips a ledger with tricky values exactly", () => {
    expect(parseSimMarkdown(renderSimMarkdown(LEDGER))).toEqual(LEDGER);
  });

  it("round-trips through a file", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-markdown-"));
    try {
      const path = join(dir, "sim.md");
      writeFileSync(path, renderSimMarkdown(LEDGER), "utf8");
      expect(parseSimMarkdown(readFileSync(path, "utf8"))).toEqual(LEDGER);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("tolerates extra blank lines", () => {
    const padded = renderSimMarkdown(LEDGER).replace("## Problems", "\n\n## Problems\n\n");
    expect(parseSimMarkdown(padded)).toEqual(LEDGER);
  });

  it("rejects a truncated document", () => {
    const cut = renderSimMarkdown(LEDGER).split("## P5")[0]!;
    expect(() => parseSimMarkdown(cut)).toThrow("ends unexpectedly");
  });

  it("rejects an unknown line", () => {
    const edited = renderSimMarkdown(LEDGER).replace("Opened round: 1", "Opened round: 1\nSurprise: yes");
    expect(() => parseSimMarkdown(edited)).toThrow("## P2");
  });

  it("rejects a bad JSON string", () => {
    const edited = renderSimMarkdown(LEDGER).replace('Root cause: "pipe | comma, test"', "Root cause: not-json");
    expect(() => parseSimMarkdown(edited)).toThrow("must be a JSON string");
  });

  it("rejects an index that disagrees with its section", () => {
    const edited = renderSimMarkdown(LEDGER).replace('- [P2](#p2): "pipe | comma, test"', '- [P2](#p2): "different name"');
    expect(() => parseSimMarkdown(edited)).toThrow("disagree on the name of P2");
  });

  it("rejects out-of-order attempt numbers", () => {
    const edited = renderSimMarkdown(LEDGER).replace("### Attempt 2", "### Attempt 3");
    expect(() => parseSimMarkdown(edited)).toThrow("numbered from 1 in order");
  });

  it("rejects a bad score", () => {
    const edited = renderSimMarkdown(LEDGER).replace("Score: 4/5", "Score: four of five");
    expect(() => parseSimMarkdown(edited)).toThrow('"Score" must look like');
  });

  it("rejects an alias to a missing problem", () => {
    const edited = renderSimMarkdown(LEDGER).replace("- P6 → [P5](#p5)", "- P6 → [P9](#p9)");
    expect(() => parseSimMarkdown(edited)).toThrow('alias target "P9"');
  });

  it("rejects trailing content", () => {
    expect(() => parseSimMarkdown(`${renderSimMarkdown(LEDGER)}\nExtra line\n`)).toThrow("unexpected content");
  });

  it("rejects a duplicate problem id", () => {
    const text = renderSimMarkdown(LEDGER);
    const section = '## P2\n\nRoot cause: "pipe | comma, test"\nOpened round: 2\n';
    const doubled = text
      .replace('- [P2](#p2): "pipe | comma, test"', '- [P2](#p2): "pipe | comma, test"\n- [P2](#p2): "pipe | comma, test"')
      .replace("## P5", `${section}\n## P5`);
    expect(() => parseSimMarkdown(doubled)).toThrow("used twice");
  });
});

describe("searchSim", () => {
  it("matches name, attempt text, files and tasks", () => {
    expect(searchSim(LEDGER, "fixture").map((problem) => problem.id)).toEqual(["P1"]);
    expect(searchSim(LEDGER, "WIN-PATH-2").map((problem) => problem.id)).toEqual(["P1"]);
    expect(searchSim(LEDGER, "a\\b.ts").map((problem) => problem.id)).toEqual(["P5"]);
    expect(searchSim(LEDGER, "pipe").map((problem) => problem.id)).toEqual(["P1", "P2"]);
    expect(searchSim(LEDGER, "nothing matches here")).toEqual([]);
  });

  it("returns every problem for a blank query", () => {
    expect(searchSim(LEDGER, "   ").map((problem) => problem.id)).toEqual(["P1", "P2", "P5"]);
  });
});
