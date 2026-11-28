# vscode-extension notes

## The contract this extension relies on

- `POST {base}/hooks/api/bots/<botId>/messages`, `Authorization: Bearer bak_…`,
  JSON `{message, thread?, wait?}` (wait in seconds, max 300). See
  `server/bot-api-host.ts` and `shared/bot-api.ts`.
- `200 {reply, thread}`; `202 {thread, status: "working" | "needs_approval"}`;
  `401` bad key, `403` API off / not allowed, `404` no such bot/thread,
  `409` busy, `429` 10 calls a minute, `502` could not answer.
- `GET` the same URL with `?thread=<id>` reads a thread back. A GET with no
  thread answers 404 "no such thread" once the key and API are good — the
  probe treats any HTTP answer as "server up", a refused connection as down.
- The Bot API listens on the webhook receiver port (`:8800` on a laptop),
  not the app port (`:8799`).
- There is no Bot API call that answers an approval; approvals are answered
  in the desktop app. Do not build in-extension approval answering unless
  the server gains such a route.
- There is no streaming and no model field: replies arrive whole, and the
  model is the bot's own setting in the desktop app.
- A key acting as the owner runs the bot at its own level with its file and
  shell tools (`botApiThread()` in `server/index.ts` is false for owner
  threads, so the `bot-api-fence.ts` confinement does not apply). A fenced
  key can only answer from what the bot already knows; the panel detects
  that refusal text and says so.

## What version 2 adds over the chat-only version 1

- `src/context.ts`: @-mentions, open-file/selection attachment, Problems
  diagnostics, the message footer that tells the bot the
  ` ```edit:path ` / ` ```shell ` block formats.
- `src/changes.ts`: workspace snapshots, change detection, checkpoints and
  restore. Binary and oversize files are tracked by hash only and never
  restored.
- `src/edits.ts`: parsing of ` ```edit:path ` and ` ```shell ` blocks.
- `src/slash.ts`: the panel's slash commands.
- `src/sessions.ts`: session history in globalState (max 20 sessions, 200
  entries each), tagged with the bot ID so switching bots does not resume
  another bot's thread.
- The provider snapshots the workspace before each turn and diffs it after;
  checkpoints live in globalState (max 8 per thread). Shell commands run
  only on a click, in a visible terminal named SanRemes, via a temp script
  file whose output is captured to a temp log file; both are deleted after.

## Verification

- `npm test`: the client against a fake HTTP server (10 tests) plus the new
  pure modules against temp dirs (22 tests).
- `scripts/verify-live.mts`: the compiled client against a real isolated
  fixture server with a fake engine (`launchVerificationServer`), mirroring
  `server/bot-api.e2e.test.ts`, plus the composed-message shape over the
  wire and snapshot/diff/restore on real files. Never verify against the
  live app or data.
- VS Code itself cannot be launched on this Linux VM, so the panel UI is
  verified by packaging + tests, not by clicking through it. Say so in
  release notes; do not claim a live UI test. The end-to-end "bot edits a
  file" flow cannot run here either: the fixture's fake engine never edits
  files.

## Rules

- Repo house rules apply (`~/workspace/sanremes/AGENTS.md`): comments only
  for what the code cannot say; Lucide icons only, no emoji as icons.
- The key lives in SecretStorage only. Never log it, never write it to a
  file, never put it in a test. The per-bot key map is SecretStorage too.
- Never apply an edit or run a command without the user's click.
