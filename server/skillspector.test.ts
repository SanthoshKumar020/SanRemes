import type { SpawnOptions } from "node:child_process";
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

import {
  scanSkillWithSkillSpector,
  skillspectorRecord,
  skillspectorWarning,
  type SkillSpectorRunner,
} from "./skillspector.ts";

const spawned = vi.hoisted(() => [] as Array<{ command: string; options: SpawnOptions }>);

// The node runner is the default path, so the spawn it performs is the one
// that reaches Windows: it must hide the console there.
vi.mock("node:child_process", async (importOriginal) => {
  const childProcess = await importOriginal<typeof import("node:child_process")>();
  return {
    ...childProcess,
    spawn(command: string, _args: readonly string[], options: SpawnOptions) {
      spawned.push({ command, options });
      const child = new EventEmitter() as unknown as ReturnType<typeof childProcess.spawn>;
      child.stdout = new EventEmitter() as unknown as typeof child.stdout;
      child.stderr = new EventEmitter() as unknown as typeof child.stderr;
      child.kill = () => true;
      queueMicrotask(() => {
        (child.stdout as unknown as EventEmitter).emit("data", Buffer.from("{\"skill\":{\"name\":\"demo\",\"source\":\"./demo\",\"scanned_at\":\"2026-12-01T00:00:00Z\"},\"execution_successful\":true,\"analysis_completeness\":{\"status\":\"complete\",\"is_complete\":true},\"risk_assessment\":{\"score\":0,\"severity\":\"LOW\",\"recommendation\":\"SAFE\",\"max_issue_severity\":\"NONE\"},\"components\":[],\"issues\":[],\"metadata\":{\"has_executable_scripts\":false,\"skillspector_version\":\"2.13.3\",\"llm_requested\":false}}"));
        (child as unknown as EventEmitter).emit("close", 0);
      });
      return child;
    },
  };
});

const json = (value: unknown) => JSON.stringify(value);
const runner = (stdout: string, code: number | null = 0, stderr = ""): SkillSpectorRunner => ({
  run: async () => ({ code, stdout, stderr }),
});
const absent: SkillSpectorRunner = { run: async () => ({ code: null, stdout: "", stderr: "", spawnError: true }) };

const report = (recommendation: string, score: number, severity: string, issues: unknown[] = []) => json({
  skill: { name: "demo", source: "./demo", scanned_at: "2026-12-01T00:00:00Z" },
  execution_successful: true,
  analysis_completeness: { status: "complete", is_complete: true },
  risk_assessment: { score, severity, recommendation, max_issue_severity: issues.length ? "HIGH" : "NONE" },
  components: [],
  issues,
  metadata: { has_executable_scripts: false, skillspector_version: "2.13.3", llm_requested: false },
});

describe("skillspector gate", () => {
  it("passes a SAFE skill as clean and not blocking", async () => {
    const scan = await scanSkillWithSkillSpector("./demo", { run: runner(report("SAFE", 0, "LOW")) });
    expect(scan.state).toBe("clean");
    expect(scan.blocking).toBe(false);
    expect(scan.recommendation).toBe("SAFE");
    expect(scan.toolVersion).toBe("2.13.3");
    expect(skillspectorWarning(scan)).toContain("clean");
    expect(skillspectorRecord(scan)).toMatchObject({ state: "clean", recommendation: "SAFE" });
  });

  it("flags CAUTION as findings without blocking enablement", async () => {
    const scan = await scanSkillWithSkillSpector("./demo", {
      run: runner(report("CAUTION", 30, "MEDIUM", [{ severity: "MEDIUM", rule_id: "P1", surface: "instructions", message: "suspicious instruction" }])),
    });
    expect(scan.state).toBe("findings");
    expect(scan.blocking).toBe(false);
    expect(scan.findings).toHaveLength(1);
    expect(scan.findings[0]).toMatchObject({ severity: "MEDIUM", rule: "P1", surface: "instructions" });
    expect(skillspectorWarning(scan)).toContain("CAUTION");
    expect(skillspectorWarning(scan)).not.toContain("blocked");
  });

  it("flags DO_NOT_INSTALL as blocking findings and keeps the worst severity first", async () => {
    const scan = await scanSkillWithSkillSpector("./demo", {
      run: runner(report("DO_NOT_INSTALL", 75, "HIGH", [
        { severity: "LOW", rule_id: "P9", message: "minor" },
        { severity: "CRITICAL", rule_id: "SC1", surface: "code", path: "run.sh", message: "curls and runs a remote script" },
      ]), 1),
    });
    expect(scan.state).toBe("findings");
    expect(scan.blocking).toBe(true);
    expect(scan.findings[0]?.severity).toBe("CRITICAL");
    expect(scan.findings[0]?.path).toBe("run.sh");
    expect(skillspectorWarning(scan)).toContain("blocked");
    expect(skillspectorRecord(scan)).toMatchObject({ state: "findings", blocking: true, issues: 2 });
  });

  it("records a missing scanner as unscanned, never as a block", async () => {
    const scan = await scanSkillWithSkillSpector("./demo", { run: absent });
    expect(scan.state).toBe("unscanned");
    expect(scan.blocking).toBe(false);
    expect(scan.detail).toContain("not installed");
    expect(skillspectorWarning(scan)).toContain("unscanned");
    expect(skillspectorRecord(scan).state).toBe("unscanned");
  });

  it("reports a scan that fails or returns bad JSON as an error", async () => {
    const refused = await scanSkillWithSkillSpector("./demo", { run: runner("", 2, "no such skill") });
    expect(refused.state).toBe("error");
    const badJson = await scanSkillWithSkillSpector("./demo", { run: runner("not json", 0) });
    expect(badJson.state).toBe("error");
    const timedOut = await scanSkillWithSkillSpector("./demo", { run: { run: async () => ({ code: null, stdout: "", stderr: "", timedOut: true }) } });
    expect(timedOut.state).toBe("error");
    expect(timedOut.detail).toContain("timed out");
  });

  it("marks an incomplete scan on the record", async () => {
    const scan = await scanSkillWithSkillSpector("./demo", {
      run: runner(json({
        risk_assessment: { score: 10, severity: "LOW", recommendation: "SAFE", max_issue_severity: "NONE" },
        analysis_completeness: { status: "partial", is_complete: false },
        issues: [],
        metadata: {},
      })),
    });
    expect(scan.incomplete).toBe(true);
    expect(skillspectorRecord(scan).incomplete).toBe(true);
  });
});

describe("node runner", () => {
  it("spawns skillspector with the console hidden on Windows", async () => {
    spawned.length = 0;
    const scan = await scanSkillWithSkillSpector("./demo", {});
    expect(scan.state).toBe("clean");
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toBe("skillspector");
    expect(spawned[0]?.options.windowsHide).toBe(true);
  });
});
