import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { createLocalFirstRouting } from "./local-first-routing.ts";

function routing() {
  return createLocalFirstRouting({ dataDir: mkdtempSync(join(tmpdir(), "local-first-")), now: () => 1700000000000 });
}

function pinned() {
  const control = routing();
  const result = control.pin("Summarize this thread", "ollama");
  expect("delegation" in result).toBe(true);
  if (!("delegation" in result)) throw new Error("pin failed");
  return { control, delegation: result.delegation };
}

describe("local-first-routing", () => {
  it("pins a task to a known local engine and routes it there", () => {
    const { control, delegation } = pinned();
    expect(delegation.status).toBe("pinned");
    expect(delegation.engine).toBe("ollama");
    expect(control.route(delegation.id)).toEqual({ to: "local", engine: "ollama" });
    expect(control.localEngines()).toContain("lmstudio");
  });

  it("refuses to pin to an engine that is not local", () => {
    const control = routing();
    const result = control.pin("Summarize this thread", "openrouter");
    expect("error" in result && result.error).toContain("is not a local engine");
  });

  it("never falls back after local failure: repeated failures leave the delegation waiting on local", () => {
    const { control, delegation } = pinned();
    for (const error of ["out of memory", "out of memory", "timed out"]) {
      const failed = control.localFailed(delegation.id, error);
      expect("delegation" in failed && failed.delegation.status).toBe("waiting");
    }
    const after = control.get(delegation.id)!;
    expect(after.failures).toHaveLength(3);
    expect(after.escalatedTo).toBeNull();
    expect(control.route(delegation.id)).toEqual({ to: "local", engine: "ollama" });
  });

  it("escalates only on an explicit manual call naming the person and the target", () => {
    const { control, delegation } = pinned();
    control.localFailed(delegation.id, "out of memory");
    const noPerson = control.escalate(delegation.id, "  ", "cloud-model");
    expect("error" in noPerson && noPerson.error).toContain("needs the person");
    const noTarget = control.escalate(delegation.id, "owner", "  ");
    expect("error" in noTarget && noTarget.error).toContain("needs a named target");
    expect(control.route(delegation.id)).toEqual({ to: "local", engine: "ollama" });
    const escalated = control.escalate(delegation.id, "owner", "cloud-model");
    expect("delegation" in escalated && escalated.delegation.status).toBe("escalated");
    expect(control.route(delegation.id)).toEqual({ to: "cloud-model", escalatedBy: "owner" });
    const again = control.escalate(delegation.id, "owner", "other-model");
    expect("error" in again && again.error).toContain("already escalated");
  });

  it("completes local work and refuses to fail or complete finished work", () => {
    const { control, delegation } = pinned();
    const done = control.complete(delegation.id);
    expect("delegation" in done && done.delegation.status).toBe("done");
    expect(control.route(delegation.id)).toEqual({ to: "done" });
    const lateFailure = control.localFailed(delegation.id, "late error");
    expect("error" in lateFailure && lateFailure.error).toContain("already done");
    const alreadyDone = control.complete(delegation.id);
    expect("error" in alreadyDone && alreadyDone.error).toContain("already done");
  });

  it("returns an error for an unknown delegation id", () => {
    const control = routing();
    expect("error" in control.route("nope")).toBe(true);
    expect(control.get("nope")).toBeNull();
  });
});
