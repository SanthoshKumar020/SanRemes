# Mid-task model switching

A thread's model can change while its turn is still running — start on a cheap model, switch to a
stronger one when the task gets hard — without losing the conversation or restarting the task.

## How it works

- The model picker stays open while a turn runs. Picking another model on a busy thread calls
  `POST /api/bots/:botId/tasks/:threadId/switch-model` with the wanted `modelSelection`.
- The endpoint validates the selection the same way a normal model change does, and refuses a
  cross-engine switch that would need Ask while the turn runs (400) — the same rule as the
  normal PATCH path.
- The switch applies **live** when the running turn's engine can switch in place; otherwise the
  thread override is stored and the **next turn** routes to the new model. The response says which:
  `applied: "live" | "next-turn"`, plus the effective selection and `effortDropped` when the new
  model does not offer the old effort level. The transcript gains an activity line either way.
- The switch is thread-scoped: the bot's default model is untouched.
- A switch to the model already in effect is a no-op (no persist, no activity line).
- Effort is kept when the new model offers it, dropped otherwise; the variant is always dropped
  by a switch (the new model starts on its default variant).

## Engine support

- **ACP drivers** (`server/drivers/acp/session-model-controls.ts`): live, via `session/set_model`
  (legacy) or `session/set_config_option` with `configId: "model"`. The agent may refuse — a
  refusal queues the switch for the next turn instead of erroring.
- **OpenAI chat driver** (`server/drivers/openai-chat.ts`): live between rounds — the pending
  model is applied at the next `complete()` call. Refused when no turn runs, the turn is ending,
  or the new model cannot use tools while the turn has tools mounted.
- **Other drivers**: no live switch — the switch is queued for the next turn.

The live attempt happens only when the wanted model is on the same engine as the running turn
(`instanceId` match). A cross-engine pick is stored and takes effect on the next turn.

## Client

- `src/lib/model-switch.ts`: `switchThreadModel(botId, threadId, selection)` posts to the endpoint.
- `src/components/ModelPickerBusyMenu.tsx`: the busy menu's model select calls it and patches
  the thread locally from the response's effective selection (a `setModel` dispatch while busy
  would 409 on persist, so the endpoint result is the source of truth).
- The busy menu keeps its effort row; effort-only changes still go through the normal path.

## Manual checks

1. Start a turn on a cheap model, open the model picker while it runs, pick a stronger model on
   the same engine — the turn continues on the new model and the transcript notes the switch.
2. Pick a model on a different engine while a turn runs — the turn finishes on the old model and
   the next turn uses the new one.
3. Pick a model that does not offer the current effort level — the switch succeeds with effort
   dropped and the badge shows no effort.
4. Pick the model already running — nothing is persisted and no activity line appears.
5. Pick a cross-engine model while the bot is on Ask — the switch is refused with a 400 and the
   model does not change.
