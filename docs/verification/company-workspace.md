# Company workspace

Launch the isolated server, bind a folder to a company, and walk the
safe-apply loop end to end: propose a file change, see its approval card,
approve it, and watch the file change only then. Nothing here touches the
user's live app or data: the launcher gives the child a temporary data
directory and home, and the workspace folder is a temporary directory too.

```sh
node --experimental-strip-types scripts/control-sanremes.ts launch
```

Run the foreground launcher directly rather than through `pnpm`; this ensures
it receives Ctrl-C and can stop its child before removing the temporary data.
It prints the fixture URL (`http://127.0.0.1:PORT`); use that URL for every
step below, from a second terminal. Mutating commands refuse silent port
discovery, so pass the URL explicitly.

Check the fixture is up:

```sh
pnpm control:sanremes doctor --url http://127.0.0.1:PORT
```

## Bind a folder

Make a temporary workspace folder with one file in it:

```sh
ROOT=$(mktemp -d)
mkdir -p "$ROOT/repo"
printf 'const x = 1;\n' > "$ROOT/repo/app.ts"
```

Create a software company, accept its proposal, and bind the folder. The
company id comes back in the create response; use it for the rest of the
recipe.

```sh
curl -s -X POST "$URL/api/companies" -H 'content-type: application/json' \
  -d '{"goal":"build a booking app for vets","packId":"software","proposal":{"mission":"Run a software company to build a booking app for vets.","roles":[{"role":"Coordinator","focus":"Owns the mission."},{"role":"Developer","focus":"Writes the code."}],"tools":[{"slug":"github","label":"GitHub","required":true}],"firstMilestone":"First working version in the room."}}'
curl -s -X POST "$URL/api/companies/{id}/accept" -H 'content-type: application/json' -d '{}'
curl -s -X PATCH "$URL/api/companies/{id}" -H 'content-type: application/json' -d "{\"workspaceRoot\":\"$ROOT\"}"
```

The PATCH response carries the company with `workspaceRoot` set to the folder,
and the folder now holds `repo/`, `artifacts/` and `notes/`. A relative path
is refused with 400, and so is the home folder itself.

## List and read

```sh
curl -s "$URL/api/companies/{id}/workspace"
curl -s "$URL/api/companies/{id}/workspace?path=repo"
curl -s "$URL/api/companies/{id}/workspace/file?path=repo/app.ts"
```

The listing shows `repo` at the root and `app.ts` inside it; the file read
returns the content with the SHA-256 of what is on disk. A `..` path is
refused with 400, and a binary file with 415.

## Propose, then approve

The company needs a room and a bot before it can propose: start the team
through the wizard, or activate it with a group and a bot first. Then propose
a change to `repo/app.ts`, with the hash the file read returned as
`expectedSha256`:

```sh
curl -s -X POST "$URL/api/companies/{id}/workspace/propose" -H 'content-type: application/json' \
  -d '{"files":[{"path":"repo/app.ts","expectedSha256":"<sha256>","newContent":"const x = 2;\n"}]}'
```

The response carries `proposalId` and `requestId`, and the room gains an
approval card listing the file with its new content. The file on disk is
still `const x = 1;` — proposing writes nothing.

```sh
curl -s "$URL/api/companies/{id}/workspace/proposals"
```

Answer the card in the room's thread (`{threadId}` is the room's thread):

```sh
curl -s -X POST "$URL/api/threads/{threadId}/respond" -H 'content-type: application/json' \
  -d '{"requestId":"<requestId>","behavior":"allow"}'
```

Now `repo/app.ts` reads `const x = 2;`, and the proposal lists as `approved`.
Answering `deny` instead leaves the file untouched and the proposal `denied`.

## The extras (v0.1.35)

```sh
curl -s "$URL/api/companies/{id}/workspace/git-status"
curl -s -X POST "$URL/api/companies/{id}/workspace/test-run" -H 'content-type: application/json' -d '{}'
curl -s -X POST "$URL/api/companies/{id}/workspace/run" -H 'content-type: application/json' -d '{"command":"echo hi"}'
curl -s "$URL/api/companies/{id}/workspace/activity"
curl -s "$URL/api/companies/{id}/workspace/comments?proposalId={proposalId}"
curl -s -X POST "$URL/api/companies/{id}/workspace/comments" -H 'content-type: application/json' \
  -d '{"proposalId":"{proposalId}","path":"repo/app.ts","line":1,"text":"Why this value?"}'
```

Git status reports the `repo/` folder's branch, dirty state and ahead/behind
(`{isRepo:false}` when it is not a repo). Test-run detects the command
(`npm test` first, then pytest, `go test`, `cargo test`) and reports
`{command:null,result:null}` when no runner is found. Run executes one
command in the workspace through the governance gate (shell class, so the
safety floor scans it): a deny refuses with 403, anything else runs because
the person typed it, and the run is logged either way. Runs are
timeout-bounded (30s, 120s for tests) and output-capped at 64 KiB. Activity
is only recorded events — file views, proposal opens, proposal cards and
decisions from the decision log, test and command runs, comments — newest
first, polled by the view; it is activity, not live cursors. A comment is
also posted into the room thread as a user message, so the bot sees it.

Focused checks:

```sh
pnpm exec vitest run server/workspace/ server/routes/workspace.test.ts server/routes/workspace-extras.test.ts
```

## The guards, checked on the fixture

1. Propose the same change again after editing `repo/app.ts` by hand: the
   answer comes back 422, "changed after review", and the file is untouched.
2. Propose a file at `../escape.ts`: the propose call is refused with 400.
3. Propose at most 10 files and 256 KiB of new content per proposal; more of
   either is refused with 400.
4. In the app, the Workspace view (CompanyRow → Workspace, or Team Meeting →
   Show code) shows the same folder, the same file, and the same proposals,
   with Approve / Reject on each pending one; the approval card shows the
   staged files before they are written. Open in VS Code opens the bound
   folder in VS Code when it is installed.

Focused checks:

```sh
pnpm exec vitest run server/workspace/paths.test.ts server/workspace/roots.test.ts server/workspace/proposals.test.ts server/workspace/git-status.test.ts server/workspace/run-command.test.ts server/workspace/test-command.test.ts server/workspace/activity-comments.test.ts server/host/workspace-apply.test.ts server/governance/classify.test.ts server/routes/workspace.test.ts server/routes/workspace-extras.test.ts server/routes/company.test.ts src/lib/company.test.ts
pnpm typecheck
pnpm lint
pnpm i18n:check
pnpm build
```
