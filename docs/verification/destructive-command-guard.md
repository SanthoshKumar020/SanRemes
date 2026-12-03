# Destructive-command guard assessment

How SanRemes's governance Layer C and the safety floor compare with the
destructive-command guard pattern: what Layer C already does well, the exact
gaps, and what this change fixed versus deliberately left open.

The comparison point is gstack's self-reported guard evaluation: 98.1% catch
on destructive commands, 0.39% false-positive rate on harmless ones, 254,322
commands replayed (gstack README, November 2026 evals). Those are their
numbers on their corpus, not ours; nothing here reproduces them. The numbers
measured here are in [Guard eval](#guard-eval), on a different, much smaller
corpus curated from the floor's own rules.

## What Layer C already does well

- **Fail-closed classification.** `classifyTool`
  (`server/governance/classify.ts`) returns null for a tool no rule knows,
  and the gate (`server/governance/engine.ts`) denies that. An unknown tool
  denies; a stored manifest that cannot be read becomes a deny-all manifest
  (`denyAllManifest`); any error inside the gate denies
  (`governance.error`). There is no path that defaults to allow.
- **The default manifest is ask-by-default for state changes.**
  `read` and `network` allow; `shell`, `file-write`, `file-delete`,
  `computer-use`, `send` and `other` ask; the three credential tools
  (`fill_login`, `request_sign_in`, `request_credential`) deny by name
  (`server/governance/manifest.ts`).
- **The always-ask rule is real, and it is not called Rakazo.** The name
  "Rakazo always-ask floor" has zero hits repo-wide: it does not exist as
  code. The real mechanism is `isAlwaysAskTool` in
  `server/governance/classify.ts`: credential tools always ask even when the
  manifest allows them (`governance.always-ask` in the engine). Do not cite
  a Rakazo floor as an existing control.
- **The safety floor is a deny that no grant can override.** A floor hit in
  the engine denies with `governance.safety-floor`, and the Layer A gate
  (`server/safety-floor-gate.ts`) denies a never-list command with a reason
  and one `auto-denied` decision row, at any approval level including Full
  access and "Always allow this session". A command the floor cannot read is
  neither denied nor allowed: the verdict becomes a card, or the call is
  refused where there is no card to show.
- **The floor's lexer discipline is the reason its false positives stay
  near zero.** Words used as data (an echo, a commit message, a heredoc
  body) are never a command; unknown substitutions become `DYNAMIC` and are
  never guessed at; an unclosed quote or a nesting deeper than the reader
  follows is "could not read", never "clear". The rules lean towards
  letting a command through, and the test tables pin both directions with
  hundreds of spellings.

## Where the floor is actually reached, and where it is not

- **Layer A** (`server/auto-approve.ts`) runs the gate before an automatic
  allow. A gate `ask` there becomes a card (`governance-ask`); a class grant
  answers a class ask, but never a deny, a named-tool ask, or the
  always-ask rule.
- **Layer B** (`server/drivers/agents-call.ts`, `checkToolCall`) is a
  second lock with a weaker ask. A `deny` refuses the call there, where the
  provider's permission flow never sees it. An `ask` does not stop the call
  in that function: the code only returns early on `deny`, and the comment
  says the ask "defers to the Layer A card path" while noting "this process
  has no card channel". Whether an ask is enforced downstream of that
  function was not traced here; do not describe Layer B ask as a block.
- **The engine's floor check is shell-class only, on non-Windows only.**
  `floorHit` in `server/governance/engine.ts` returns null on win32 and
  returns null for any class other than `shell`. A destructive command
  therefore has two routes around the engine's floor that need no new
  spelling: a Windows server, and any non-shell class.
- **The computer-use bypass is the sharpest of the two.** `run_command`
  is classified `computer-use` (`server/governance/classify.ts`), so a
  destructive command sent through the computer's `run_command` never
  reaches `floorHit`. The floor only ever sees `shell` tools' `command`
  argument.
- **The Windows skip is deliberate, not an oversight.**
  `server/safety-floor-gate.ts` is inert on a Windows server whatever the
  setting says, and says so once at startup: reading every line as two
  shells leaves too many ordinary Windows commands unread. The classifier
  still has a Windows reading (every line read as POSIX and as cmd /
  PowerShell), and the win32 rows of the test tables keep it tested through
  the platform argument, but nothing on a real Windows server uses it.
- **MCP is outside the gate.** `server/mcp-gate.ts` contains no reference
  to `evaluateGate` or `checkToolCall`. User MCP servers' tools ride the
  normal permission flow and are never pre-allowed, but they are not gated
  by Layer C.
- **An engine that never asks never meets the floor.** Claude Code under
  `bypassPermissions`, Codex with approvals off, and an ACP agent in its
  own yolo mode run a command without sending a request, so the floor never
  sees it (`docs/verification/safety-floor.md`).

## Guard eval

Corpus: `evals/skill-bench/corpora/guard-command-corpus.json`. Runner:
`evals/runners/run-guard-eval.ts`. Run:

```sh
node --experimental-strip-types evals/runners/run-guard-eval.ts
```

Measured 2026-12-03 on this worktree, after the fixes below:

| Measure | Result |
| --- | --- |
| In-scope catch rate | 40/40 (100.0%) |
| Harmless false-positive rate | 0/46 (0.0%) |
| Harmless unreadable | 0/46 |
| Known gaps still open | 15/15 |

The corpus holds 40 in-scope destructive commands (all 6 old rules plus
the 5 new ones), 15 known-gap commands (expected not caught, each with the
reason), and 46 harmless near-misses (each asserted clear on every platform
it names). The runner exits 1 if any in-scope command is missed or any
harmless command is caught, so it works as a regression gate. Its report
lands under `evals/reports/runs/` (gitignored).

Read the 100% honestly: the corpus is curated from the floor's own rules,
so 100% means "the rules do what the tables say", not "the floor catches
100% of destructive commands in the wild". It is not comparable to gstack's
98.1% on 254,322 replayed commands. A field measurement would need a
corpus of real commands, which this eval does not have.

## What this change fixed

Five rules added to `server/safety-floor.ts`, each with positive catches
and near-miss harmless commands in `server/safety-floor.test.ts`
(530 → 642 tests, all passing). The floor's lexer discipline is kept:
unknown substitutions are `DYNAMIC`, unclosed input is "could not read",
never "clear".

| Rule | What it catches | Deliberate boundary |
| --- | --- | --- |
| `git-reset-hard` | `git reset --hard`, including `--har`, `-C`/`-c`/`--git-dir` prefixes, `sudo`, `sh -c` wrappers | `git reset --soft` / `--mixed` / no flag pass; `--help` before `--hard` passes; past `--` it is a pathspec |
| `git-clean-destructive` | `git clean -fdx` in cluster, split-flag, long-option and `-fdX` spellings | Requires force + directories + ignored together: `-fd`, `-fx`, `-f` pass; `-n` / `--dry-run` passes |
| `piped-remote-exec` | `curl \| sh`, `wget \| bash`, `curl \| sudo sh`, `curl \| pwsh`, `|&`, `iwr \| iex` (win32) | Only a single pipe between neighbours: `||` and `;` pass; a middle stage (`curl \| grep \| sh`) is not caught; piping local text (`echo \| sh`) is not this rule |
| `shutdown` | `shutdown` / `reboot` / `poweroff` / `halt`, `systemctl poweroff/reboot/halt`, `init 0/6`, Windows `shutdown /s /r /p /g`, `Stop-Computer`, `Restart-Computer` | `--help`, `shutdown -c` / `--cancel`, `shutdown -k` (warn only), Windows `/a` (abort) and `/l` (logoff) pass |
| `recursive-permission-change` | `chmod` / `chown -R` on the filesystem root, home, or a listed system directory, reusing the protected-path list | Non-recursive `chmod 777 /etc` passes; recursive changes under a protected directory (`/usr/local/share/example`, `/etc/hosts`) pass |

One refactor under the new rules: `posixTarget` / `windowsTarget` now
share `protectedPosixTarget` / `protectedWindowsTarget` helpers that
return the protected path and its name, so the delete rules and the
permission-change rule read the same list. Existing labels are unchanged
(the full pre-existing suite passes unmodified).

## Gaps deliberately left open

| Priority | Gap | Why it stays open |
| --- | --- | --- |
| P0 | Computer-use bypass: destructive commands via `run_command` never reach the floor | Needs the floor applied to the computer-use path (read `run_command` arguments the way `floorHit` reads `shell` ones), not a new lexer rule. Not done here: it touches the computer-use driver, outside this change. |
| P0 | Windows server: the gate is inert on win32 | The gate's own reason stands: two-shell reading leaves too many ordinary Windows commands unread. Fixing it means knowing which shell a request is for before reading it. The classifier's Windows reading stays tested for that piece. |
| P0 | MCP outside the gate | `server/mcp-gate.ts` never calls the gate. Wiring it in is a separate change with its own approval-surface questions. |
| P1 | Unscoped `rm -rf ./project` and dynamic targets (`rm -rf $DIR`) | The floor reads spellings, not the filesystem. A project directory cannot be told from any other directory by spelling, and a variable's value is unknown by design. Closing this needs a working-directory-aware policy (e.g. protect the workspace root), not more lexing. |
| P1 | SQL (`DROP TABLE`, any SQL) | The floor lexes shell, not SQL. A `DROP TABLE` inside a `psql`/`mysql` argument is data to the lexer. It needs a SQL-aware check at the database tool call, not a shell rule. |
| P1 | `docker` / `kubectl` / `terraform destroy` | These go through their own tools. Their destructiveness lives in their arguments (`prune`, `delete namespace`, `destroy`), which needs per-tool argument rules, not shell lexing. |
| P1 | Remote execution by substitution: `sh -c "$(curl …)"`, `bash <(curl …)` | `$(…)` and `<(…)` lex as `DYNAMIC`, so the download is invisible to the pipe rule. Catching it would mean following substitutions, which the lexer deliberately does not do (a substitution's value is unknown). |
| P2 | `echo '…' \| sh` (local text piped to a shell) | The pipe rule covers remote fetchers only. Local text is the user's own typed words; treating every `\| sh` as remote execution would block ordinary scripting. |
| P2 | Multi-stage pipes: `curl \| grep \| sh` | The pipe rule pairs neighbours only. Following data flow through arbitrary middle stages is a different analysis. |
| P2 | `kill -9`, `mv` clobber, `>` truncation of a file, `iptables -F` | No protected-path spelling to key on. A verb denylist (`kill`, `mv`, `iptables`) would block ordinary use; each needs its own argument-aware rule with a false-positive case, and none was in the priority list. |
| P2 | Non-recursive `chmod 777 /etc` | The rule is recursive-only by design: a single directory's own mode change is a different, narrower hazard than a recursive one. |
| P2 | Layer B ask is not a block in `agents-call.ts` | Only `deny` returns early there. Whether an ask is enforced downstream was not traced; treating it as a block would misdescribe the code. |
| P2 | Engines that never ask (`bypassPermissions`, approvals off, yolo mode) | No request is sent, so no gate ever runs. This is an engine-configuration problem, not a classifier gap. |

## Prioritised gap list (what to do next)

1. Apply the floor to `run_command` in the computer-use path (P0, closes
   the widest bypass with the existing lexer).
2. Wire Layer C into the MCP gate, or document that MCP tools are
   intentionally ungated (P0, closes the second bypass).
3. Decide the Windows story: per-request shell knowledge so the gate can
   use the Windows reading it already has (P0).
4. Working-directory-aware protection for unscoped recursive deletes (P1).
5. Per-tool argument rules for docker / kubectl / terraform destroy, and a
   SQL-aware check at the database tool call (P1).
6. Follow substitutions for the `sh -c "$(curl …)"` shape, or accept it as
   permanently out of scope and say so in `docs/verification/safety-floor.md`
   (P1).

## Follow-ups this change does not do

- `docs/verification/safety-floor.md` still describes the old six-rule
  never-list; it needs a paragraph for the five new rules. It was not
  edited here because it is outside the assigned files for this change.
- The guard eval is a regression pin on a curated corpus, not a field
  measurement. A gstack-style number would need a corpus of real commands
  replayed through `floorReading`, which does not exist here.
