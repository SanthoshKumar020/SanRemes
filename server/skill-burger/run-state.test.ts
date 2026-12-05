// A checkpoint of a run still going belongs to that run; only a paused, failed, or interrupted run can be taken,
// and a finished run leaves nothing behind.
import { existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { workflowSchema, type Workflow } from "../../shared/skill-burger/format.ts";
import { createRunStates } from "./run-state.ts";
import type { RunState } from "./runner.ts";

const wf = (steps: unknown[]): Workflow => workflowSchema.parse({ version: 1, summary: "Make the csv", args: {}, steps });
const state = (extra: Partial<RunState>): RunState => ({
  id: "11111111-1111-4111-8111-111111111111", name: "make-csv", botId: "b1", threadId: "t1", sha256: "x",
  workflow: wf([{ id: "s1", kind: "shell", label: "Fetch", run: "curl -s https://example.com/a.json -o a.json" }]),
  args: {}, results: {}, createdAt: Date.now(), ...extra,
});

describe("run checkpoints", () => {
  it("refuses a checkpoint of a run still going, and takes a paused or interrupted one once", () => {
    const dir = mkdtempSync(join(tmpdir(), "burger-states-"));
    const states = createRunStates(dir);
    states.save(state({ status: "running" }));
    expect(states.take(state({}).id, "b1")).toBeNull();
    expect(existsSync(join(dir, `${state({}).id}.json`))).toBe(true);
    states.save(state({ status: "interrupted" }));
    expect(states.take(state({}).id, "b1")?.status).toBe("interrupted");
    expect(states.take(state({}).id, "b1")).toBeNull();
    states.save(state({ status: "paused", waiting: { step: "s1", type: "ai_step" } }));
    expect(states.take(state({}).id, "b1")?.status).toBe("paused");
    expect(states.take(state({}).id, "someone-else")).toBeNull();
  });

  it("lists every saved run, newest first, and a finished run leaves no file", () => {
    const dir = mkdtempSync(join(tmpdir(), "burger-states-"));
    const states = createRunStates(dir);
    const now = Date.now();
    states.save(state({ createdAt: now }));
    states.save(state({ id: "22222222-2222-4222-8222-222222222222", createdAt: now + 1_000 }));
    expect(states.list().map((one) => one.id)).toEqual(["22222222-2222-4222-8222-222222222222", "11111111-1111-4111-8111-111111111111"]);
    states.discard("22222222-2222-4222-8222-222222222222");
    expect(states.list().map((one) => one.id)).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(existsSync(join(dir, "22222222-2222-4222-8222-222222222222.json"))).toBe(false);
  });
});
