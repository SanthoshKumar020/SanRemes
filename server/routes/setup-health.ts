// Setup health check: GET reads the doctor's checks grouped into server, AI key and apps; POST runs the safe fix
// for one check. The fixes run in "start" mode, which is safe here because this server already holds the data
// folder's lease. Only the owner or an admin may read or fix: a check summary names what is wrong with this
// server's own data.
import { DATA_DIR } from "../config.ts";
import { defaultChecks, runDoctor, type RunDoctorOptions } from "../doctor/run.ts";
import type { CheckResult, DoctorReport } from "../doctor/types.ts";
import { serverVersion } from "../environment.ts";
import { ownerOrAdmin, type RequestAuth } from "../request-auth.ts";
import { groupSetupHealth, type SetupHealthGroup } from "../setup-health.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface SetupHealthRouteDeps {
  dataDir?: string;
  version?: string;
  run?: (options: RunDoctorOptions) => DoctorReport;
  isOwnerOrAdmin?: (auth: RequestAuth) => boolean;
}

export interface SetupHealthResponse {
  at: string;
  version: string;
  counts: DoctorReport["counts"];
  groups: SetupHealthGroup[];
  fixed?: CheckResult;
}

export function createSetupHealthRoutes(deps: SetupHealthRouteDeps = {}): RouteHandler {
  const dataDir = deps.dataDir ?? DATA_DIR;
  const version = deps.version ?? serverVersion();
  const run = deps.run ?? runDoctor;
  const isOwnerOrAdmin = deps.isOwnerOrAdmin ?? ownerOrAdmin;
  const report = (fix: boolean, checks?: RunDoctorOptions["checks"]) =>
    run({ dataDir, version, mode: "start", fix, ...(checks ? { checks } : {}) });
  const body = (current: DoctorReport, fixed?: CheckResult): SetupHealthResponse => ({
    at: current.at,
    version: current.version,
    counts: current.counts,
    groups: groupSetupHealth(current),
    ...(fixed ? { fixed } : {}),
  });
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/setup-health" && path !== "/api/setup-health/fix") return PASS;
    if (!isOwnerOrAdmin(auth)) return json(res, 403, { error: "Only the owner or an admin can check this server's health." });
    if (method === "GET" && path === "/api/setup-health") return json(res, 200, body(report(false)));
    if (method === "POST" && path === "/api/setup-health/fix") {
      const parsed = await readBody(req, 2048);
      const checkId = typeof parsed?.checkId === "string" ? parsed.checkId : "";
      const check = defaultChecks().find((candidate) => candidate.id === checkId);
      if (!check) return json(res, 404, { error: "no such check" });
      const fixed = report(true, [check]);
      if (!fixed.fix.ran) return json(res, 409, { error: fixed.fix.why ?? "The fix could not run." });
      const current = report(false);
      return json(res, 200, body(current, fixed.checks[0]));
    }
    return PASS;
  };
}
