import { describe, expect, it } from "vitest";

import type { CheckResult, DoctorReport } from "./doctor/types.ts";
import { groupSetupHealth } from "./setup-health.ts";

const check = (id: string, status: CheckResult["status"] = "ok"): CheckResult => ({
  id, title: id, looksAt: id, status, summary: `${id} is ${status}`, fixable: false, blocking: false,
});

const report = (ids: string[]): DoctorReport => ({
  dataDir: "/tmp/fixture", version: "0.1.20", at: "2026-11-30T00:00:00.000Z",
  fix: { asked: false, ran: false }, checks: ids.map((id) => check(id)), backup: null,
  counts: { checked: ids.length, problems: 0, fixed: 0, blocking: 0 },
});

describe("groupSetupHealth", () => {
  it("groups the doctor's eleven checks into server, AI key and apps", () => {
    const groups = groupSetupHealth(report([
      "data-format", "lease", "folders", "registry", "temp-files", "engine-runs", "messages-db", "secret-modes", "settings-file", "provider", "tools",
    ]));
    expect(groups.map((group) => [group.id, group.checks.map((result) => result.id)])).toEqual([
      ["server", ["data-format", "lease", "folders", "temp-files", "messages-db", "settings-file"]],
      ["ai-key", ["engine-runs", "secret-modes", "provider", "tools"]],
      ["apps", ["registry"]],
    ]);
  });

  it("shows a check id the doctor adds later under server rather than dropping it", () => {
    const groups = groupSetupHealth(report(["future-check"]));
    expect(groups[0]).toEqual({ id: "server", checks: [expect.objectContaining({ id: "future-check" })] });
  });
});
