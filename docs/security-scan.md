# Security scan (Inbox + MCP + skills)

A built-in scanner that reads an MCP server's tool definitions and a skill's
files and flags what they *can* do: send data out, read credentials, run
shell commands, delete or overwrite files, or carry prompt-injection-style
instructions. Adapted from the agent-governance-toolkit MCP Security Scanner
and QwenPaw's Skill Scanner (see the survey in
`~/workspace/research_notes/nousresearch-org-sanremes-fit-20261204/report.md`
and `~/workspace/research_notes/six-repos-sanremes-fit-20261205/report.md`);
the logic is SanRemes' own, the code is not copied.

## What it scans

- **MCP servers**: the tool list the Test button probes (`tools/list` only).
  It never calls a tool.
- **Skills**: every text file in the skill's folder (SKILL.md plus bundled
  scripts, at most 32 files / 512 KB, no symlinks out of the folder, no
  dot-directories, no `node_modules`, depth at most 2). It never runs one.

A scan runs on demand (`POST /api/security-scan/run`), after a server is
added, imported, or replaced, and after a skill is installed or enabled.
The external SkillSpector CLI (`server/skillspector.ts`) stays the install
gate; this scanner is the always-available second look.

## What a finding means

A finding flags a **capability, not intent**. A file-upload tool really can
send files out, so it is flagged and the person decides whether that is
fine. Each finding names the rule, the severity, why it matters, and the
exact tool or file and line it came from.

Severities: `critical` (prompt injection in a tool description),
`high` (hidden instructions, exfiltration, credential access, destructive
actions, typosquatting a built-in provider, shell pipes),
`medium` (shell execution, overbroad tools, base64 blobs),
`low` (reading credentials from environment variables in scripts).

## Where findings surface

- **Inbox**: one row per flagged source (kind `scan`, tab `info`), newest
  first. Opening it opens the MCP servers page; dismissing it dismisses
  every live finding of that source. On a Team Cloud only the owner and
  admins see scan rows. Held work (a coordinator turn parked on a question)
  also lands in the inbox as an `ask` row with no card: opening it opens
  the conversation where the question waits. It leaves when the work
  resumes and is never dismissed, because the work still waits.
- **Connectors page**: `SecurityScanPanel` under the MCP server list, with
  a per-server worst-severity badge on each flagged server's card, a
  re-scan per source, and dismiss per source.

## Storage

`security-scan.json` in the data dir, beside `place-inbox.json`: the latest
report per source, which finding ids were dismissed, and which sources were
read. A finding dismissed once stays dismissed across re-scans — only a NEW
finding (a new rule, tool, file, or line) surfaces again. A re-scan replaces
a source's findings; sources that no longer exist are pruned on a scan-all.

## Limits

- Static analysis only. It reads definitions and text; it cannot see what a
  tool does at runtime, and it can miss hidden instructions worded to evade
  the rules. It is a second look, not a guarantee.
- A server the probe cannot reach (needs sign-in, runs on another computer,
  unreachable) is not recorded: the Test button is the way to check it.
- Dismissal is per source, not per finding, and on a Team Cloud it is not
  role-gated: a member who guesses a `scan:<source>` row id could dismiss a
  finding through the API. The inbox only shows scan rows to the owner and
  admins, so this needs the id, but a role check on dismiss is still owed.
- Scan read-marks are global on a team: one admin marking all read marks
  them read for every admin.
