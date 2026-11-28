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

## Verification

- `npm test`: the client against a fake HTTP server (10 tests).
- `scripts/verify-live.mts`: the compiled client against a real isolated
  fixture server with a fake engine (`launchVerificationServer`), mirroring
  `server/bot-api.e2e.test.ts`. Never verify against the live app or data.
- VS Code itself cannot be launched on this Linux VM, so the panel UI is
  verified by packaging + tests, not by clicking through it. Say so in
  release notes; do not claim a live UI test.

## Rules

- Repo house rules apply (`~/workspace/sanremes/AGENTS.md`): comments only
  for what the code cannot say; Lucide icons only, no emoji as icons.
- The key lives in SecretStorage only. Never log it, never write it to a
  file, never put it in a test.
