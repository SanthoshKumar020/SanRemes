# Governance gate

A native, fail-closed policy gate for SanRemes bots. No dependency, no key,
no telemetry, nothing leaves the machine. The Microsoft Agent Governance
Toolkit was a pattern reference only: deny-by-default with a `require_approval`
outcome, and a hash-chained audit entry (SHA-256 over timestamp + agent id +
action + decision + previous hash, genesis `'0'`×64).

## How it works

Every tool call passes through `evaluateGate` (`server/governance/engine.ts`)
before it runs. The verdict is one of `allow | deny | ask`:

- `deny` wins over every automatic approval, Full access included. Only a
  person's explicit tap on a card, or a manifest change, can override it.
- `ask` turns a would-be auto-approve into a card carrying the gate's
  `rule`, `reason` and `scope`. A request the existing rules would already
  have carded keeps its own reason: the gate only speaks when it changes the
  outcome.
- `allow` leaves the existing approval logic untouched.

On any error, any tool the classifier does not know, or any command the
safety floor cannot read, the gate denies. A stored manifest that cannot be
read denies everything until the file is fixed.

## Choke points

- **Layer A — `server/auto-approve.ts` `autoVerdict`.** The gate consults
  the bot's manifest (stored, or the defaults) before any grant: saved
  commands, remembered MCP tools, own-file reads, Full access. A deny returns
  `approve: null` with source `governance-deny`; an ask converts a would-be
  approve into a card with source `governance-ask` and the governance detail
  the card shows, while a request the existing rules would already have
  carded keeps its own source (`native-approval`, `no-grant`, ...).
  `server/index.ts` only passes
  `botId`, `threadId` and the shell command (when the request carries one)
  into the existing verdict call, and forwards `verdict.governance` into
  `runtimeRequestCardFields` (`server/request-card.ts`, field on
  `OptionCardData` in `packages/phone-protocol/src/wire.ts`).
- **Layer B — `server/drivers/agents-call.ts` `callTool`.** The harness
  process has no card channel, so here a deny refuses the call with an error
  result and an ask defers to the Layer A card path (the call runs; see the
  gap below). The check runs after argument bounds, before any dispatch,
  and reads the same manifest file, so the main server and the harness agree.
- **Layer C — MCP (`server/mcp-gate.ts`, `ToolScope`).** Not touched. It runs
  as a separate process, so the gate cannot call into it; the existing
  `toolScope` enforcement stands and is the boundary (see below).

## Scope manifests

Stored server-side at `<data>/governance/scopes.json` (0600), one per bot,
keyed by bot id. The UI edits them through the scope endpoints; the file is
never read from the client.

```ts
type GovernanceToolClass = "shell" | "file-write" | "file-delete" | "computer-use" | "send" | "network" | "read" | "other";
type GovernanceVerdict = "allow" | "deny" | "ask";
interface ScopeManifest {
  botId: string;
  version: 1;
  intent?: string;
  classes: Record<GovernanceToolClass, GovernanceVerdict>;
  tools?: Record<string, GovernanceVerdict>;
  labels?: Record<string, "public" | "internal" | "confidential">;
  updatedAt: string;
}
```

Defaults for a bot with no stored manifest: `read` and `network` allow;
`shell`, `file-write`, `file-delete`, `computer-use`, `send` and `other` ask;
credential tools (`fill_login`, `request_sign_in`, `request_credential`)
deny by name. A named-tool verdict beats its class verdict. An unknown tool
denies. `normalizeManifest` drops unknown classes, tools and labels, fills
missing classes with the defaults, and stamps `updatedAt` itself.

Dangerous tools are classified first: `vm_exec` / `run_python` / `exec` are
shell; `write_file` / `edit_file` / `append_file` are file-write;
`delete_file` / `remove_file` are file-delete; `shared_computer` and the
computer click/type/screenshot tools are computer-use; anything
`isOutboundTool` names is send; `mcp__*__invoke_api_endpoint` is a send.

## Session intent and scope

`beginTurn` records the turn's declared intent per thread
(`server/governance/sessions.ts`): truncated to 200 characters and
secret-redacted. Audit rows carry it. The session scope also holds
`allowConfidential`, default false; nothing in the server sets it yet, so the
confidential exception below is currently unreachable — the engine supports
it and it is unit-tested, but no UI or server caller grants it.

## Data labels

`labels` in the manifest maps a path substring to `public | internal |
confidential`; built-in patterns (`.env`, `.pem`, `.key`, credentials,
secrets, tokens, `.ssh/`, `.aws/`, `.gnupg/`) are confidential by default.
The gate denies file-write, file-delete and send tools touching
confidential-labelled data unless the manifest explicitly allows that class
**and** the session scope covers it. At Layer A the request carries no file
paths, so the label rule's teeth are in `callTool`, where the full arguments
are visible.

## Safety floor

The floor's never-list stays a deny inside the gate, whether the floor toggle
is on or not (`rm -rf /`, formatting a disk, and the rest of
`server/safety-floor.ts`), applied to shell commands on non-Windows servers.
A command the floor cannot read denies too.

## Audit log

`server/decision-log.ts` is extended, not forked. Every row now carries
`hash` and `prevHash`, chained in append order (SHA-256 over timestamp, bot
id, tool, decision, previous hash; genesis `'0'`×64). Rows written before
hash chaining have no hash and are skipped by verification. Rows may also
carry per-turn attribution: `intent`, `model`, `provider`, `promptTokens`,
`completionTokens`, written by `recordTurnUsage`, wired at the one
turn-completion site where model, provider and token counts are known
(`turn.completed` in `server/index.ts`, next to `bookTurnUsage`). The new
`turn-usage` rows are filtered out of the bot activity feed
(`server/activity.ts`).

Endpoints (all behind the existing auth gate, in `server/routes/governance.ts`):

- `GET /api/governance/audit-verify` → `{ verified, entriesChecked, firstBadIndex }`
  (`firstBadIndex` counts among the checked, hashed rows).
- `GET /api/governance/scope?botId=` → `{ manifest }` (stored, or the defaults).
- `PUT /api/governance/scope` with `{ botId, manifest }` → `{ manifest }` (saved).

## What is NOT yet enforced

- **Layer C (MCP).** The gate does not reach the separate MCP process.
  A bot whose `toolScope` permits an MCP tool can still call it through MCP
  even if its governance manifest would deny the class; `toolScope` is the
  only enforcement there. Unifying the two is a separate task.
- **Ask in the harness.** `callTool` cannot raise a card: an ask verdict
  there lets the call run and relies on Layer A (the provider raising a
  permission request) to force the human decision. A provider that never
  raises one for a harness tool means that tool's ask is advisory only until
  a harness-side approval channel exists.
- **Confidential coverage.** No caller sets `allowConfidential` yet, so
  confidential-touching writes and sends deny in practice.
- **Full access.** A governance deny or ask binds a Full-access bot too.
  That is deliberate (fail-closed), but it is a behaviour change from Full's
  previous literal promise: a bot that used to run shell commands freely now
  gets a card, and a denied tool stays denied until its manifest changes.

## Laptop checks

On the Windows laptop (packaged app, his data, his bots):

1. Start the app, open a bot, `GET /api/governance/scope?botId=<id>` returns
   the default manifest.
2. `PUT` a manifest with `shell: "deny"` for that bot, then ask it to run a
   shell command: the card (or refusal) must name the governance rule, and
   the command must not run.
3. `GET /api/governance/audit-verify` returns `verified: true` with
   `entriesChecked` growing as turns complete.
4. Full-access bot, default manifest: a shell request must still produce a
   card instead of running silently.
