import { describe, expect, it } from "vitest";

import { rungBlockers } from "./rung.ts";

describe("rung", () => {
  it("blocks nothing when no tests were approved", () => {
    expect(rungBlockers({})).toEqual([]);
    expect(rungBlockers({ approvedTests: [] })).toEqual([]);
  });

  it("blocks every approved test with no passing result", () => {
    expect(rungBlockers({ approvedTests: ["unit", "e2e"] })).toEqual(["unit", "e2e"]);
    expect(rungBlockers({ approvedTests: ["unit", "e2e"], testResults: { unit: "fail" } })).toEqual(["unit", "e2e"]);
  });

  it("unblocks a test once it passes, and only that one", () => {
    expect(rungBlockers({ approvedTests: ["unit", "e2e"], testResults: { unit: "pass" } })).toEqual(["e2e"]);
    expect(rungBlockers({ approvedTests: ["unit", "e2e"], testResults: { unit: "pass", e2e: "pass" } })).toEqual([]);
  });

  it("blocks a test again when its latest result turns to fail", () => {
    expect(rungBlockers({ approvedTests: ["unit"], testResults: { unit: "fail" } })).toEqual(["unit"]);
  });
});
