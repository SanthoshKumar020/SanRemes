// Mid-task model switching: what a switch to `wanted` actually runs on.
//
// A switch is thread-scoped: the bot's default never moves. The live turn takes the
// new model when it can; otherwise the thread keeps the new model for its next turn.
// A reasoning variant is a turn-start concern, so a switch never carries one — the
// next turn's variant is picked when idle. An effort level rides along only when the
// new model offers it; otherwise it is dropped and the next turn runs the model's
// default effort (a turn that starts with an unoffered effort is refused at dispatch,
// so a dropped effort is never silently kept).
import type { EffortLevel, ModelSelection } from "../shared/wire.ts";

export interface EffectiveSwitchSelection {
  selection: ModelSelection;
  /** The wanted effort is not offered by the new model, so it was dropped. */
  effortDropped: boolean;
}

/**
 * The selection a switch to `wanted` runs on. `offeredEfforts` is the new model's
 * offered effort levels on the engine running the turn; when unknown (the switch is
 * queued for another engine) the effort is kept as-is and the next turn's dispatch
 * refuses it if the new model does not offer it, as any model change does.
 */
export function effectiveSwitchSelection(
  wanted: ModelSelection,
  offeredEfforts: readonly EffortLevel[] | undefined,
): EffectiveSwitchSelection {
  const { instanceId, model } = wanted;
  if (wanted.effort === undefined || offeredEfforts === undefined || offeredEfforts.includes(wanted.effort)) {
    return { selection: { instanceId, model, ...(wanted.effort ? { effort: wanted.effort } : {}) }, effortDropped: false };
  }
  return { selection: { instanceId, model }, effortDropped: true };
}
