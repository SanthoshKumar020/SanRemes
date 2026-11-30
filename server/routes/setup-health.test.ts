// GET and POST /api/setup-health: the doctor's checks grouped for setup, and the safe fix for one check.
import { describe, expect, it, vi } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import type { CheckResult, DoctorReport } from "../doctor/types.ts";
import { createSetupHealthRoutes } from "./setup-health.ts";
import { PASS } from "./table.ts";

const admin: RequestAuth = { kind: "loopback", scopes: ["admin", "client"] };
const member = { kind: "session", scopes: ["client"], via: "bearer", session: { id: "s1" } } as unknown as RequestAuth;

const check = (id: string, status: CheckResult["status"] = "ok", fixable = false): CheckResult => ({
  id, title: id, looksAt: id, status, summary: `${id} is ${status}`, fixable, blocking: false,
});

const report = (checks: CheckResult[], fix: DoctorReport["fix"] = { asked: false, ran: false }): DoctorReport => ({
  dataDir: "/tmp/fixture", version: "0.1.20", at: "2026-11-30T00:00:00.000Z",
  fix, checks, backup: null,
  counts: { checked: checks.length, problems: checks.filter((result) => result.status === "problem").length, fixed: 0, blocking: 0 },
});

function setup(run: (options: { fix: boolean; checks?: { id: string }[] }) => DoctorReport, isOwnerOrAdmin: (auth: RequestAuth) => boolean = () => true) {
  const route = createSetupHealthRoutes({ dataDir: "/tmp/fixture", version: "0.1.20", run: run as never, isOwnerOrAdmin });
  const call = async (method: string, path: string, auth: RequestAuth, body: unknown = undefined) => {
    let answer: { status: number; body: unknown } | undefined;
    const handled = await route({ req: {} as never, res: {} as never, url: new URL(`http://x${path}`), path, method, auth,
      json: (_res: unknown, status: number, value: unknown) => { answer = { status, body: value }; }, readBody: async () => body } as never);
    return handled === PASS ? "pass" : answer!;
  };
  return { call };
}

describe("the setup health routes", () => {
  it("GET groups the checks into server, AI key and apps", async () => {
    const { call } = setup(() => report([check("folders"), check("secret-modes"), check("registry")]));
    const answer = await call("GET", "/api/setup-health", admin);
    expect(answer).toMatchObject({ status: 200, body: {
      counts: { checked: 3, problems: 0 },
      groups: [
        { id: "server", checks: [{ id: "folders" }] },
        { id: "ai-key", checks: [{ id: "secret-modes" }] },
        { id: "apps", checks: [{ id: "registry" }] },
      ],
    } });
  });

  it("POST fix runs the repair for that one check only, then reports the fresh state", async () => {
    const run = vi.fn()
      .mockReturnValueOnce(report([check("registry", "fixed", false)], { asked: true, ran: true }))
      .mockReturnValueOnce(report([check("registry", "ok")]));
    const { call } = setup(run);
    const answer = await call("POST", "/api/setup-health/fix", admin, { checkId: "registry" });
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[0]![0]).toMatchObject({ fix: true, checks: [{ id: "registry" }] });
    expect(run.mock.calls[1]![0]).toMatchObject({ fix: false });
    expect(answer).toMatchObject({ status: 200, body: { fixed: { id: "registry", status: "fixed" }, counts: { problems: 0 } } });
  });

  it("POST fix refuses an unknown check and a caller who is not the owner or an admin", async () => {
    const { call } = setup(() => report([]));
    expect(await call("POST", "/api/setup-health/fix", admin, { checkId: "nope" })).toEqual({ status: 404, body: { error: "no such check" } });
    const refused = setup(() => report([]), () => false);
    expect(await refused.call("GET", "/api/setup-health", member)).toEqual({ status: 403, body: { error: "Only the owner or an admin can check this server's health." } });
  });

  it("POST fix reports 409 when the repair could not run", async () => {
    const { call } = setup(() => report([check("registry", "problem", true)], { asked: true, ran: false, why: "Something blocks it. Nothing was changed." }));
    expect(await call("POST", "/api/setup-health/fix", admin, { checkId: "registry" }))
      .toEqual({ status: 409, body: { error: "Something blocks it. Nothing was changed." } });
  });

  it("passes on other paths", async () => {
    const { call } = setup(() => report([]));
    expect(await call("GET", "/api/health", admin)).toBe("pass");
  });
});
