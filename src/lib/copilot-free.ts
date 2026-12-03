import { BUILT_IN_INSTANCE_DRIVERS } from "./built-in-instances";
import { configuredModelInstances } from "./engine-rail";
import type { InstanceInfo, ModelSelection } from "@/state/store";

/** The built-in instance Copilot Free runs on. */
export const COPILOT_FREE_INSTANCE_ID = "githubCopilot";

/** Copilot Free's driver, for the approval-mode switch check. */
export const COPILOT_FREE_DRIVER = BUILT_IN_INSTANCE_DRIVERS[COPILOT_FREE_INSTANCE_ID];

/** The selection that switches a bot to Copilot Free, or null when it is not set up: unavailable, or
 * no model it offers now. The default model wins when it is still offered, else the first offered one. */
export function copilotFreeSelection(instances: readonly InstanceInfo[]): ModelSelection | null {
  const instance = configuredModelInstances(instances)
    .find((candidate) => candidate.instanceId === COPILOT_FREE_INSTANCE_ID && !candidate.policy);
  if (!instance) return null;
  const offered = instance.models.options.filter((option) => !option.orgBlocked && !option.needsCliUpdate
    && (instance.snapshot.authenticated !== false || option.custom));
  const model = offered.find((option) => option.id === instance.models.default)?.id ?? offered[0]?.id;
  return model ? { instanceId: instance.instanceId, model } : null;
}
