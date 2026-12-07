# Sustained goals

A sustained goal is one objective per thread that the agent keeps working
toward across turns, sessions and restarts, instead of a goal that only
exists inside one chat or one bounded run.

## How it works

- **Registering.** When a person starts a goal from the chat (`/goal` in a
  one-on-one thread, or the goal control in a room), the goal run registers
  the objective as the thread's sustained goal
  (`server/sustained-goals.ts`: `registerSustainedGoal`). The run itself is
  still bounded (at most `GROUP_GOAL_MAX_TURNS` turns); the objective is
  what survives. Routine runs pass a `runId`, so they do **not** register —
  a routine's objective belongs to the routine, not to the thread.
- **Superseding.** Registering a new goal for a thread marks the previous
  active one done with the recap "Superseded by a new goal." — the thread
  keeps exactly one active objective, and the old one is never silently
  dropped.
- **Pinning.** Every turn rebuilds its system prompt with the thread's
  active sustained goal (`sustainedGoalPrompt` in `server/system-prompt.ts`,
  a volatile section, so compaction of the transcript cannot drop it). The
  model is told to keep working toward it and to say plainly when the work
  is done, not to claim completion while work remains. Goal titles are
  redacted for secrets before they reach the prompt.
- **Closing.** When the goal run finishes, the run's outcome closes the
  stored objective (`closeSustainedGoal`, called from
  `server/host/goal-cards.ts` `finish`), with the run's detail as the recap
  — or a plain sentence per outcome ("Completed.", "Stopped to ask the
  person.", "Blocked.", "Ran out of turns.", "Paused.", "Stopped by you.",
  "Failed."). The person can also close it from the banner in the chat
  header (PATCH `status: "done"`, recap "Closed by you.").
- **Header.** The thread's active sustained goal shows in a slim bar under
  the chat header (`src/components/SustainedGoalBanner.tsx`, in both
  `ChatView` and `GroupView`), with a Complete button.
- **Persistence.** Goals live in `goals.json` per bot (`server/goals/store.ts`),
  alongside the per-bot goals the home screen already lists. The store
  re-reads the file when another process changed it, so the routes table
  and the turn registry cannot clobber each other's writes. A goal created
  in one session is still the thread's active goal after the app restarts.

## What this is not

- **Not auto-resume.** After a restart the objective is still there, but
  no work replays itself: the person reopens the thread and the agent picks
  up from the pinned goal, it never blindly re-runs tool calls it is unsure
  about.
- **Not a longer run.** Goal runs keep their turn cap; the sustained part is
  the objective, not an unbounded run.
- **Not a timeout change.** There is no per-turn wall-clock timeout in the
  turn pipeline to widen; goal runs keep their existing wait cap.
- **Not a model tool.** There is no `complete_goal` tool: the agent's
  completion decision flows through the existing run finish, and the person
  closes from the banner.

## Manual checks

1. Start a goal from a DM (`/goal`): the banner appears under the header
   with the goal's title.
2. Send another message in the same thread: the banner stays, and the
   model keeps the goal in view.
3. Restart the app and reopen the thread: the banner is still there.
4. Start a second goal in the same thread: the banner shows the new one;
   the first appears as done with "Superseded by a new goal." on the home
   screen's goals list.
5. Complete from the banner: it disappears; the goal shows as done with
   "Closed by you."
