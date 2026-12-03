// The setup health check groups the doctor's checks (server/doctor/run.ts) into the three things a person checks
// after setup: this server's data folder, the AI key and engines, and the apps (bots and rooms) in the registry.
// A check id the doctor adds later lands in the server group, so it is shown rather than dropped.
import type { CheckResult, DoctorReport } from "./doctor/types.ts";

export type SetupHealthGroupId = "server" | "ai-key" | "apps";

export interface SetupHealthGroup {
  id: SetupHealthGroupId;
  checks: CheckResult[];
}

const GROUP_OF: Record<string, SetupHealthGroupId> = {
  "data-format": "server",
  lease: "server",
  folders: "server",
  "messages-db": "server",
  "settings-file": "server",
  "temp-files": "server",
  "secret-modes": "ai-key",
  "engine-runs": "ai-key",
  provider: "ai-key",
  tools: "ai-key",
  registry: "apps",
};

export const SETUP_HEALTH_GROUP_ORDER: SetupHealthGroupId[] = ["server", "ai-key", "apps"];

export function groupSetupHealth(report: DoctorReport): SetupHealthGroup[] {
  const groups = new Map<SetupHealthGroupId, CheckResult[]>(
    SETUP_HEALTH_GROUP_ORDER.map((id) => [id, []]),
  );
  for (const check of report.checks) groups.get(GROUP_OF[check.id] ?? "server")!.push(check);
  return SETUP_HEALTH_GROUP_ORDER.map((id) => ({ id, checks: groups.get(id)! }));
}
