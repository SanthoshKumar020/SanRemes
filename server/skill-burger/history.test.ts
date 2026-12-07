// A run cut off mid-run shows as interrupted, with the steps it had done, until the bot resumes it or a day passes.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { workflowSchema, type Workflow } from "../../shared/skill-burger/format.ts";
import { createRunHistory } from "./history.ts";
import { RUN_STATE_TTL_MS } from "./run-state.ts";
import type { RunState } from "./runner.ts";

const wf = (steps: unknown[]): Workflow => workflowSchema.parse({ version: 1, summary: "Make the csv", args: {}, steps });
const state = (extra: Partial<RunState>): RunState => ({
  id: "11111111-1111-4111-8111-111111111111", name: "make-csv", botId: "b1", threadId: "t1", sha256: "x",
  workflow: wf([
    { id: "s1", kind: "shell", label: "Fetch", run: "true" },
    { id: "s2", kind: "shell", label: "Convert", run: "true" },
  ]),
  args: {}, results: { s1: { state: "done", output: {} } }, status: "interrupted", createdAt: 1_000, ...extra,
});

describe("interrupted runs in history", () => {
  it("records one, keeps the steps it had done, and does not record it twice", () => {
    const history = createRunHistory(mkdtempSync(join(tmpdir(), "burger-history-")), () => 2_000);
    const where = { name: "make-csv", botId: "b1", threadId: "t1" };
    history.recordInterrupted(where, state({}));
    history.recordInterrupted(where, state({}));
    const runs = history.list("make-csv");
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ run: "11111111-1111-4111-8111-111111111111", status: "interrupted", startedAt: 2_000 });
    expect(runs[0]!.steps).toEqual([
      { id: "s1", label: "Fetch", state: "done" },
      { id: "s2", label: "Convert", state: "waiting" },
    ]);
  });

  it("shows an interrupted run as stopped once its checkpoint is a day old", () => {
    let now = 1_000;
    const dir = mkdtempSync(join(tmpdir(), "burger-history-"));
    const history = createRunHistory(dir, () => now);
    history.recordInterrupted({ name: "make-csv", botId: "b1", threadId: "t1" }, state({}));
    expect(history.list("make-csv")[0]!.status).toBe("interrupted");
    now = 1_000 + RUN_STATE_TTL_MS + 1;
    expect(createRunHistory(dir, () => now).list("make-csv")[0]!.status).toBe("cancelled");
  });
});
