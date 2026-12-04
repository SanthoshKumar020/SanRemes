import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { emptySim, loadSim, nextProblemId, parseSimJson, parseSimMemory, saveSim, serializeSim } from "./sim.ts";

const SAMPLE = {
  next_id: 3,
  carried_from: "v0.1.38/copilot",
  aliases: { P6: "P5" },
  problems: [
    {
      id: "P1",
      name: "Windows paths break the fixture runner",
      opened_round: 1,
      attempts: [
        {
          round: 1,
          sample: "fixture-runner",
          accepted: true,
          backfilled: false,
          what: "Normalize paths to posix before comparing",
          files: ["server/testing/fixture.ts"],
          predicted: ["win-path-1", "win-path-2"],
          fixed: ["win-path-1"],
          missed: ["win-path-2"],
          passed: 4,
          total: 5,
          domain: "workspace/v0.1.38/copilot",
        },
      ],
    },
    { id: "P2", name: "Flaky Playwright timing", opened_round: 2, attempts: [] },
  ],
};

describe("emptySim", () => {
  it("starts with no problems and the first id free", () => {
    expect(emptySim()).toEqual({ next_id: 1, carried_from: null, aliases: {}, problems: [] });
    expect(emptySim("v0.1.37/groq").carried_from).toBe("v0.1.37/groq");
  });

  it("allocates problem ids in order", () => {
    expect(nextProblemId(emptySim())).toBe("P1");
  });
});

describe("parseSimMemory", () => {
  it("accepts a complete document", () => {
    expect(parseSimMemory(SAMPLE).problems).toHaveLength(2);
  });

  it("rejects a duplicate problem id", () => {
    expect(() =>
      parseSimMemory({ ...SAMPLE, problems: [SAMPLE.problems[0], SAMPLE.problems[0]] }),
    ).toThrow('id "P1" is used twice');
  });

  it("rejects a non-object document", () => {
    expect(() => parseSimMemory("nope")).toThrow("must be an object");
  });

  it("rejects a next_id below 1", () => {
    expect(() => parseSimMemory({ ...SAMPLE, next_id: 0 })).toThrow("positive integer");
  });

  it("rejects an attempt with a missing outcome field", () => {
    const broken = structuredClone(SAMPLE);
    delete (broken.problems[0]?.attempts[0] as Record<string, unknown> | undefined)?.passed;
    expect(() => parseSimMemory(broken)).toThrow("passed must be a non-negative integer");
  });
});

describe("parseSimJson and serializeSim", () => {
  it("round-trips a document", () => {
    expect(parseSimJson(serializeSim(parseSimMemory(SAMPLE)))).toEqual(parseSimMemory(SAMPLE));
  });

  it("rejects text that is not JSON", () => {
    expect(() => parseSimJson("{not json")).toThrow("not valid JSON");
  });

  it("rejects JSON with the wrong shape", () => {
    expect(() =>
      parseSimJson('{"next_id": 1, "carried_from": null, "aliases": {}, "problems": {}}'),
    ).toThrow("must be an array");
  });
});

describe("loadSim and saveSim", () => {
  it("round-trips through a file", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-memory-"));
    try {
      const path = join(dir, "sim.json");
      const sim = parseSimMemory(SAMPLE);
      saveSim(path, sim);
      expect(loadSim(path)).toEqual(sim);
      expect(readFileSync(path, "utf8")).toContain('"carried_from": "v0.1.38/copilot"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("throws when the file is missing", () => {
    expect(() => loadSim(join(tmpdir(), "sim-memory-does-not-exist.json"))).toThrow();
  });
});
