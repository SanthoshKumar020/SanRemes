# Per-topic access

One thread's file and shell work can be confined to its own project folder.
This is the one per-topic-access piece that was genuinely missing: sharing a
topic with a teammate, giving a topic its own folder, and setting a topic's
approval mode all existed already. Nothing confined a thread's work to its
folder.

## Modes

- **Full** (default): a thread works anywhere the bot may work, as before.
- **Restricted**: the thread's file and shell work is confined to the
  thread's project folder — the folder chosen when the topic was created
  (`task.cwd`, pinned at creation; own thread folders live under
  `task-workspaces/<bot>/<thread>`).

Switch while the topic is idle, from the chat ⋯ menu → **Access**. The
server refuses the switch while the topic is busy (409), mirroring the
surface rule. The mode is stored on the task record, so it survives a
restart.

## What Restricted confines

Checked at the agents-call guard seam, after the session-mode guard and
before the Layer C governance guard, for every turn of the thread:

- `file_write` / `file_delete`: the path argument must resolve inside the
  thread's project folder.
- `file_read`: allowed inside the folder, plus the carve-outs a turn needs
  to work at all — the skills library and the bot's own workspace.
- Local shell: absolute-path tokens in the command are scanned
  best-effort; a path outside the folder refuses the call. Relative paths
  resolve inside the folder already, because the shell runs there.
- `shared_computer` write/delete/run_command/computer_call: refused —
  that surface has no folder to stay inside.
- `vm_exec`: refused — a VM shell cannot be folder-scoped here.
- `run_python`: untouched — its sandbox already cannot read outside its
  empty folder.

The model is told the mode in its system prompt (`topic-access` section),
so it plans inside the folder instead of discovering the boundary by
refusal. Changing a thread's folder after creation is deliberately not
supported — nanobot fixes the folder at save time.

## Open risks (documented, not hidden)

- **Symlinks are not resolved.** A symlink inside the folder that points
  outside it is not followed by the check; a thread that creates one can
  escape the boundary. Treat Restricted as a guardrail against mistakes
  and ordinary drift, not as a sandbox for a hostile prompt.
- **Best-effort shell scan.** The shell check looks for absolute paths in
  the command text; a path built at runtime (a variable, a redirect, a
  subshell) is not caught.
- **No per-tool hiding.** Restricted threads still list the write tools;
  a refused call explains why.

## Plumbing

- `server/topic-access.ts`: the mode type, folder resolution, confinement
  predicate, guard, and the prompt section.
- The turn environment carries the scope: `SANREMES_TOPIC_ACCESS` /
  `SANREMES_TOPIC_FOLDER` via `agentsServerEnv` (allow-listed in
  `AGENTS_MCP_ENV`), read by `toolCallContextFromEnv` into
  `ToolCallContext.topicAccess`.
- `WireTask.accessMode` carries the mode to the client; the chat ⋯ menu
  sets it through PATCH `/api/bots/:id/tasks/:threadId` (`accessMode` in
  `TASK_PATCH_FIELDS`, and in the route's body allow-list).

## What is NOT this feature

- Team sharing of a topic with another person (a separate wave-2 item).
- Changing a thread's folder after creation.
- Claude-driver turns: they get the prompt note only; the guard sits on
  the agents-call seam.
- Temporary chats do not default to Restricted (a follow-up option).
