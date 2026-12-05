# Turn modes — Ask, Debug, Plan, Normal

One thread, one mode, switched from the chat's ⋯ menu (Turn mode). The mode is
per thread and lives in memory on the server (`server/readonly-guard.ts`) — it
does not survive a restart, and it is not part of the bot's settings.

| Mode | What the model is told | What is enforced |
| --- | --- | --- |
| Normal | Nothing | Nothing; the governance gate still decides per tool call. |
| Ask | Answer from what you can read; do not change, create, delete, send or run anything. | The read-only guard refuses every state-changing tool call before Layer C. |
| Debug | Find what is wrong before fixing anything; trace the cause, explain it, suggest the fix; apply one only when the person says to. | Nothing — Debug keeps full tools, like kilocode's Debug mode. |
| Plan | Nothing (predates this item; guard-only). | The read-only guard, plus the planning tools (`todowrite`, `task`, `askuserquestion`). |

## Seams

- Enforcement: `guardAllows` in `server/readonly-guard.ts`, the first lock in
  `server/drivers/agents-call.ts` `callTool`. A refused call is reported back
  to the model as an error with the reason.
- Instruction: `modePrompt` in `server/system-prompt.ts`, wired into
  `buildSystemPrompt` as the volatile `mode` section, right after the soul and
  ahead of every section that names a tool. The direct turn, the room turn and
  the "what the model sees" preview all pass the thread's mode, so the preview
  shows the same bytes the turn gets.
- Switch: `POST /api/session-mode { threadId, mode }`
  (`server/routes/session-mode.ts`); the client reads it with
  `src/lib/session-mode.ts` and switches from the ⋯ menu.

## Limits, stated plainly

- Ask does not hide write tools from the model's tool list — the guard and the
  instruction are the seams. The model may still consider a write, then be
  refused and told why.
- Debug injects no trace data into the turn. The trace viewer under Usage
  (waterfall + timeline) is the trace surface; Debug tells the model to use
  the transcript and the trace to diagnose.
- A mode is per thread, not per bot: two threads of one bot can be in
  different modes. The guard and the prompt both key on the thread id.
- Group rooms pass the room thread's mode the same way direct turns do.
