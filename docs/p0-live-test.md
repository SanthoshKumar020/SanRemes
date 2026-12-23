# P0 live test — script for the first real-account run

The smallest end-to-end script that turns "experimental, not live-tested"
into dated evidence — or an honest failure log. It covers the four P0
surfaces: the Telegram scan → command → reply loop, one live connector
test each for GitHub, Notion, and one Google tool, and a company-pack
first run.

> **Status today: not run.** As of SanRemes 1.4.0 none of these flows has
> been verified against real accounts end to end. This page is the script
> for that run, not a record of one. A status in
> [connector-matrix.md](connector-matrix.md),
> [telegram-bridge.md](telegram-bridge.md), or the README changes only
> after a dated run of this script is logged below — pass or fail.

## Rules for the run

- **Your accounts, your machine, provider sign-in pages only.** Never
  share a password, token, API key, or session cookie for a test; never
  paste one into chat, an issue, or the log. Sign-in happens on the
  provider's own page. If a step seems to need a pasted secret, stop —
  that is a finding, not a workaround (see secret handling in
  [OPERATOR.md](OPERATOR.md#secret-handling--read-before-touching-any-dashboard)).
- **Throwaway targets.** A test GitHub repo, a test Notion workspace/page,
  a test Google Sheet/Doc you created for this. No production data, no
  other people's workspaces.
- **Reads first, one small write, clean up.** Verify every bot answer
  against what the provider's own UI shows. A plausible answer that does
  not match is a fail.
- **Stop at the first failure in a section**, log it exactly (error text,
  redacted), and move to the next section. Do not improvise around a
  failure with a different account or a pasted token.
- **Record the build.** App version (expected: 1.4.0, the current stable
  release), install source (official Windows installer / source), OS,
  and the model the bot used. A result without a version updates nothing.
- Deeper per-tool procedure (all pack tools, both connection paths,
  cancel/revoke cases): [connector-live-test.md](connector-live-test.md).
  This P0 script is the minimum subset; where they overlap, that page's
  detail wins.

## 0. Setup (once)

- [ ] Install the current stable release (1.4.0 Windows installer from the
      official GitHub releases page, or source install on macOS/Ubuntu —
      see README Quick start). Note version + OS in the log.
- [ ] A model is ready: GitHub Copilot free plan signed in, or a free
      Groq key saved in Settings. Note which.
- [ ] Telegram relay deployed per [OPERATOR.md](OPERATOR.md#1-telegram-relay)
      and `GET /health` on the relay returns `{ok, botUsername}`.
      Desktop pointed at it (`SANREMES_TELEGRAM_RELAY_URL` if the in-app
      default is still the placeholder).
- [ ] Test targets created: one throwaway GitHub repo (with one known
      file/issue), one Notion test page (with a known title and a line of
      text), one Google Sheet or Doc (with known cell/text content).
- [ ] Failure log (below) open, timer ready. Screenshot anything odd —
      but never the Telegram pairing QR, and redact account emails/IDs
      before sharing.

## 1. Telegram: scan → command → reply

Prerequisite: relay deployed and healthy (above). Use your own Telegram
account; if possible, a second account for the negative test.

1. [ ] In SanRemes: **Settings → Connected apps → Telegram → Enable
       Telegram**. A QR code appears. (If it says "Relay not set up yet",
       log it and stop this section — the relay URL/deploy is the bug,
       there is no token to go find.)
2. [ ] Scan the QR with the phone camera; Telegram opens the bot chat.
       Tap **Start**.
3. [ ] Settings flips to **Linked to @yourname** by itself, and the
       username is yours. Record how long it took.
4. [ ] In the bot chat send `/help` — the command list comes back.
5. [ ] Send `/status` — the reply describes what is actually running in
       the app right now (compare with the app; "nothing running" is a
       valid reply only if true).
6. [ ] Send `/companies` — your companies (or an honest "none yet")
       match Home → Your companies.
7. [ ] Send `/needs` — matches the app's Needs you inbox (empty is fine
       if empty).
8. [ ] Send `/ask what is my first milestone?` (or another question with
       a checkable answer). **Known gap to verify, not assume:** if the
       answer lands in SanRemes but no reply comes back to Telegram, log
       exactly that — ask-reply routing is part of what this test proves
       or disproves.
9. [ ] Trigger a Needs-you item in the app (e.g. a bot blocked on a tool)
       and confirm a ping arrives in Telegram. Then `/pause`, trigger
       another, confirm no ping; `/resume`, confirm pings return.
10. [ ] Negative test: message the bot from a second, unlinked Telegram
        account (`/status`). It must get no forwarded command and no
        data — ignored or a plain not-linked response only.
11. [ ] Restart SanRemes; send `/status` again — link survives without
        re-scanning. (Also restart the relay once if you operate it:
        link survival proves persistent `RELAY_DATA_FILE`.)
12. [ ] Send `/unlink`; confirm Settings shows unlinked, `/status` no
        longer returns data, and re-linking by scanning again works.
        Leave it in whichever state you prefer and log which.

**Pass =** steps 1–7, 9–12 behave as written, with step 8's behaviour
recorded either way. Anything else is a logged failure with the exact
step number.

## 2. GitHub live test (software pack, required tool)

Matrix status today: **Working** (code path), not live-tested. Test the
path you will actually recommend, and record which one: free MCP
(**Plugins → MCP servers → Add server**, GitHub's official hosted server,
OAuth or PAT) or Composio with your own project key (wizard **Connect
GitHub**). A pass on one path says nothing about the other.

1. [ ] Connect via the chosen path, signing in only on GitHub's page.
       Note the consent scope asked for — broader than the test needs is
       a finding even on a pass.
2. [ ] Confirm tools are actually advertised (count > 0). "Connected"
       with zero tools is a fail. If you used free MCP, the company
       wizard row may still show not-connected (it reads the Composio
       inventory) — expected; log it as such, not as a failure.
3. [ ] Grant GitHub only to the seats that should have it (Developer /
       QA / DevOps in a software company). Confirm a bot without the
       grant cannot use it, or is blocked into Needs you with connect /
       another way / skip.
4. [ ] Safe read: ask the granted bot to list/describe the throwaway
       repo (name, default branch, the known file or issue). Compare
       against github.com. Mismatch = fail.
5. [ ] Safe write: approve exactly one small write to the test repo
       (e.g. open an issue titled `sanremes p0 live test`), verify it on
       github.com, then close it.
6. [ ] Restart SanRemes; repeat the safe read without signing in again.
7. [ ] Cancel case: disconnect/revoke, start connecting again, cancel on
       GitHub's page, **Check again** — nothing connected, nothing
       granted, no stuck spinner.

## 3. Notion live test (marketing pack, required tool)

Matrix status today: **Working** (code path), not live-tested. Same
path-recording rule as GitHub: free MCP (Notion's official hosted server,
OAuth 2.0 + PKCE) or Composio own-key.

1. [ ] Connect via the chosen path on Notion's own sign-in page; note
       which workspace/pages the consent grants access to.
2. [ ] Tools advertised (count > 0); wizard-row behaviour recorded as
       with GitHub.
3. [ ] Grant only to the marketing seats that use it; ungranted bot is
       blocked into Needs you.
4. [ ] Safe read: ask the bot to find the test page by its known title
       and quote its known line. Compare against Notion itself.
5. [ ] Safe write: approve one small write (append a line
       `sanremes p0 live test` to the test page, or create a test page),
       verify in Notion, then delete/undo it.
6. [ ] Restart; repeat the safe read.
7. [ ] Cancel case as with GitHub.

## 4. One Google tool live test (pick one, record which)

Pick **Google Sheets** (data pack, required) or **Google Docs** (student
pack, required). Matrix status today: **Limited** — the free MCP path
needs your own Google Cloud project with the matching APIs enabled and an
OAuth client; the Composio path needs your own Composio key. That gate is
part of the test: record how long setup actually took and where it hurt.

1. [ ] Do the setup for the chosen path (Google Cloud project + APIs +
       OAuth client for free MCP, or Composio key for the wizard path).
       Log every step that docs did not predict.
2. [ ] Connect, signing in only on Google's page; note consent scope.
3. [ ] Tools advertised (count > 0); grant only to the seats that use
       the tool; ungranted bot blocked into Needs you.
4. [ ] Safe read: Sheets — read the known cell/range and report the
       values; Docs — read the test doc and quote its known line.
       Compare against the file itself.
5. [ ] Safe write: Sheets — write `sanremes p0 live test` into one empty
       cell, verify, clear it. Docs — append the same line, verify,
       remove it.
6. [ ] Restart; repeat the safe read.
7. [ ] Cancel case as above. Note specifically: Gmail-style send
       approvals are **not** part of this test — do not test sending
       mail in the P0 run.

## 5. Company-pack first run

One full first run, timed, on the build a new user would install. Pick
the pack matching the connectors you just tested (software if GitHub,
marketing if Notion, data/student if Google) so the required tool is the
one already proven — or deliberately pick a pack whose required tool you
skip, to prove the limited-tools path. Record which and why.
Guide: [company-first-run.md](company-first-run.md).

1. [ ] Fresh state if possible (new install or no existing company with
       the same goal). Home → **Start a company**.
2. [ ] Enter a real goal in your own words; pick (or accept the
       suggested) pack; **See the proposal**.
3. [ ] Review the proposal: mission, team roles, tools checklist
       (Required vs Optional, experimental/broken tools labelled and
       never required), first milestone. Edit one thing (mission or
       milestone) to prove editing works. **Accept proposal**.
4. [ ] Software/data packs: choose or skip the working folder. Confirm
       bots cannot touch files outside it without approval.
5. [ ] Connect step: connect the required tool (or **Continue with
       limited tools** if testing the skip path); skip every optional
       tool. Confirm no experimental/broken tool blocks progress, and a
       cancelled sign-in leaves nothing connected.
6. [ ] Company overview appears: pack, roster, folder, each tool with
       the roles it is granted to and a Revoke option. Grants match the
       matrix (e.g. GitHub not granted to Designer).
7. [ ] **Meet the team**: introduce yourself, restate the goal, point
       the team at the first milestone. The team responds in the room;
       questions land in Needs you, not as silent stalls.
8. [ ] Let the team take the first real step toward the milestone.
       Approve/reject at least one proposed action and confirm the
       approval gate actually gates (nothing happens before approval).
9. [ ] Note total elapsed time, every confusing label, and every place
       you needed knowledge the UI/docs did not give you. Those notes
       are the product output of this test, not an afterthought.
10. [ ] Restart the app: company, roster, grants, and room history
        survive.

**Pass =** a company exists, the team is met, the first milestone is
underway with approvals gating actions, and the required tool is either
connected-and-used or honestly skipped via limited tools. A first run
that needs a workaround not in
[company-first-run.md](company-first-run.md) is a logged failure even if
you eventually got through.

## Failure log template

One row per section run (pass or fail). Keep it in this file's PR/issue or
copy the table into the tracking issue — but keep exactly one canonical
log, and never put tokens, emails, or account IDs in it.

| Date | App version / OS / install source | Section & path | Result | Evidence (what you saw, exact error text redacted) | Follow-up (issue / doc change) |
| --- | --- | --- | --- | --- | --- |
| YYYY-MM-DD | 1.4.0 / Windows 11 / official installer | 1. Telegram scan→command→reply | pass / fail at step N | e.g. "Linked in ~5s; /status correct; /ask answered in app, no Telegram reply" | #issue or "none" |
| YYYY-MM-DD | | 2. GitHub (free MCP / Composio own-key) | | | |
| YYYY-MM-DD | | 3. Notion (free MCP / Composio own-key) | | | |
| YYYY-MM-DD | | 4. Google Sheets or Docs (path) | | | |
| YYYY-MM-DD | | 5. Company pack first run (pack) | | | |

Rules for the log:

- A "pass" row needs evidence a sceptic could check: what the bot
  answered vs what the provider UI showed, timings, tool counts. "Worked
  fine" is not evidence.
- A fail row names the step number and the exact (redacted) error. Do
  not soften a fail into "mostly works".
- Partial results stay partial: e.g. Telegram linking passing while
  `/ask` replies do not return to Telegram is two facts, logged as such.

## After the run: updating the docs honestly

- [ ] For each passed section, update the status wording with date +
      version + path: [telegram-bridge.md](telegram-bridge.md),
      [connector-matrix.md](connector-matrix.md) (per tool, per path),
      README, [known-limitations.md](known-limitations.md). "Live-tested
      2026-… on 1.4.0 via free MCP" — never a bare "works".
- [ ] For each failed section, file/fix the bug and leave the
      "experimental / not live-tested" wording exactly as is.
- [ ] Anything that surprised you in setup (Google Cloud steps, consent
      scopes, wizard-row mismatch) goes into the relevant doc in the same
      change — the next tester should not rediscover it.

## Related

- [OPERATOR.md](OPERATOR.md) — deploy checklist for relay / RSI / growth
- [connector-live-test.md](connector-live-test.md) — full per-tool procedure
- [connector-matrix.md](connector-matrix.md) — statuses this script can change
- [company-first-run.md](company-first-run.md) — the first-run guide under test
- [soft-launch-checklist.md](soft-launch-checklist.md) — first 5–10 external users
