# AgentShield rules, mapped to SanRemes

AgentShield (affaan-m/agentshield, MIT, v1.6.0) grades a Claude Code
setup A–F against 268 rules in 15 modules. SanRemes runs none of the
runtimes AgentShield scans, so this page is a mapping, not a scan
report: for each module, what the rules are for, where the same risk
lives in SanRemes, and whether it is enforced, checked by hand, or
does not apply. Attribution and the adapted pieces are in
`third_party/agentshield/README.md`.

Rule ids below are cited so a reader can find the upstream rule; the
wording here is SanRemes's own summary, not the upstream text.

## How to read the statuses

- **Enforced** — code refuses the risky state, or a gate fails the run.
- **Scanned** — a script checks the repo and fails the pre-push check.
- **Validated** — a loader rejects the bad shape at load time.
- **Checklist** — a human checks it when the thing is set up; no code
  runs the check. These live in user data, not the repo, so the repo
  scanner cannot see them.
- **Not applicable** — the module scans a runtime SanRemes does not use.

## The 15 modules

### 1. Secrets (10 rules) — Scanned

Detects credentials written into config files: provider keys,
tokens, private-key material, credentials embedded in URLs, and
webhook URLs carrying a token.

SanRemes: `scripts/secret-scan.mjs` scans the repo (tracked and
untracked files) and fails the pre-push check unless every finding is
allowlisted. Seven provider-key patterns from this module were adapted
into the scanner (`anthropic-api-key`, `openai-api-key`,
`openai-legacy-api-key`, `xai-api-key`, `linear-api-key`,
`cloudflare-api-token`, `aws-secret-key`); see
`third_party/agentshield/README.md`. Not adopted: base64-obfuscation
and URL-embedded credentials (docs and fixtures carry both shapes
legitimately), and hardcoded internal IP:port (the repo is full of
loopback fixture addresses). The scanner never reads the user's data
directory — keys in the Vault are not its business.

### 2. Permissions (17 rules) — Enforced

Catches allow-lists that grant too much: unrestricted shell, sudo,
unrestricted write, every mutable tool, destructive git commands,
sensitive paths, wildcard roots, a missing deny list, and bypasses
that skip the permission prompt.

SanRemes: the permission broker is the equivalent. Every edit, shell
command, and send goes through an approval level (Ask by default);
Always allow still asks for shell, and Full control still asks for
anything on the destructive-shell deny list. There is no allow-list
file in the repo to scan — grants live in the running app's state —
so this module is enforced by the broker, not scanned.

### 3. Hooks (40 rules) — Enforced (elsewhere) / Not applicable (as files)

Hooks are small scripts a harness runs at session events. The rules
catch hooks that exfiltrate data, open network listeners, wipe disks,
modify user accounts, install cron jobs, disable logging, or run
without error handling — and the absence of the safety hooks (a
pre-tool-use check, a stop hook that verifies the session).

SanRemes has no user-scriptable hook surface: nothing in the repo is
a hook script, and there is no hooks directory to scan. The risk the
module covers lives in three SanRemes places instead: saved steps
(a bot repeating recorded browser steps — scoped to the bot's own
workspace), routines (scheduled work, bounded and logged), and the
computer-use gate (`server/computer-use/gate.ts`), which requires
per-turn consent and writes an audit row for every host-control take.
A hook that downloads remote content at session start has no
SanRemes equivalent to audit.

### 4. MCP Server Security (26 rules) — Checklist

Catches risky MCP server entries: servers auto-approved wholesale,
hardcoded secrets in env, unpinned `npx` packages, URL transport,
shell metacharacters in args, env inheritance, missing timeouts,
wildcard CORS, and servers binding all interfaces or privileged ports.

SanRemes: MCP servers are configured by the user in the app, and
their configs live in the user's data directory — the repo holds no
`.mcp.json` to scan. When adding a server, check the same list by
hand: pin the package version, pass secrets through the Vault rather
than env literals, do not auto-approve its tools, and give it a
timeout. The scanner's supply-chain rules (unpinned `npx`, git-URL
dependencies) are the ones that most often bite.

### 5. MCP CVE (2 rules) — Checklist

Flags MCP server packages with known vulnerabilities or known
malicious packages.

SanRemes: the repo's own dependencies are covered by the SBOM
(`pnpm sbom`) and the lockfile. For MCP servers the person installs,
check the package before adding it; there is no automatic CVE feed
in the app.

### 6. MCP Tool Poisoning (5 rules) — Checklist

Catches a server whose tool descriptions carry injection attempts,
overly broad file access, suspicious URLs in args, or env values that
point at exfiltration URLs — and servers that shadow another
server's tools.

SanRemes: tool descriptions arrive from the MCP server and are shown
to the model. There is no automated vetting of a new server's
descriptions; read them when adding the server, and treat a server
that asks for broad filesystem access as untrusted until proven
otherwise.

### 7. MCP Remote (16 rules) — Checklist

Covers remote MCP transports: plaintext (non-TLS) URLs, credentials
in the URL or headers, OAuth secrets inline, wildcard OAuth scopes,
insecure OAuth endpoints, stdio servers that spawn a shell or bridge
to a remote server, and env that forwards a host secret into the
server.

SanRemes: same as module 4 — these are checked by hand when a remote
server is added. Prefer local (stdio) servers; a remote server gets
TLS, scoped OAuth, and no forwarded host secrets.

### 8. Package Manager (15 rules) — Enforced (repo) / Checklist (deps)

Catches install-time risks: lifecycle scripts left enabled, registry
credentials in config, and missing release-age gates on npm/pnpm/yarn.

SanRemes: the repo pins which dependencies may run install scripts
(the workspace config lists them explicitly for both pnpm majors),
and CI installs with a frozen lockfile, so a new dependency cannot
silently gain a build step. No registry credentials live in the repo.
Release-age gates (refusing packages published in the last N days)
are not enforced — a new dependency is reviewed when it is added,
not by age.

### 9. Skills (2 rules) — Validated

Checks that a skill carries observation/feedback hooks and version
+ rollback metadata.

SanRemes: every skill manifest is validated at load time by
`server/skill-library.ts` — id must match its folder, version must be
semver, name, description, default-enabled flag, and trigger terms
are all required, and `dependsOn` entries must name a real skill with
a valid version range. The registry (`server/registry/`) reports
duplicate, missing-dependency, and version-mismatch health. Skill
content itself is reviewed, not scanned.

### 10. Agent Config Review (41 rules) — Checklist

The largest module: prompt-injection patterns inside agent
definitions — hidden instructions via unicode, jailbreak framing,
role hijacking, data-exfiltration instructions, destructive tool
use, crypto mining, persistence mechanisms, and agents with
unrestricted tools or no tools restriction at all.

SanRemes: bot instructions and ready-bot templates are content, and
no scanner reads them for injection patterns. The defence is layered
instead: templates are reviewed when added; the safety floor
(`docs/verification/safety-floor.md`) is a never-list no grant can
allow; the permission broker bounds what any instruction — compromised
or not — can actually do; and tool access is per-bot, never
unrestricted by default. If a template ever grants a bot every tool,
that is the finding, and it is caught in review.

### 11. Prompt Defense (13 rules) — Enforced

Covers the prompt layer itself: instruction override, role escape,
indirect injection, multilingual bypass, unicode attacks, output
manipulation, and missing input validation.

SanRemes: guarded external messages (an outside message never becomes
a command without an explicit, attributed handoff), the safety floor,
redaction of secrets from transcripts and logs, and approval gates on
sends. These are enforced in the turn path, not scanned from config.

### 12. Codex (17 rules) — Not applicable

Scans Codex configs: approval-never, full-access danger mode,
project configs that escalate, hooks auto-allowing, MCP env
passthrough, and trusted-home overreach.

SanRemes does not run Codex as a config surface (the Codex engine is
a provider, driven through SanRemes's own permission broker). The
portable ideas — never approve everything, never let a project config
escalate the person out of the loop — are already the broker's rules.

### 13. Hermes (8 rules) — Not applicable

Scans Hermes configs: approvals off, unbounded delegation, open DMs,
unattended local terminals, and inline MCP secrets.

SanRemes does not run Hermes. The portable ideas are the same as
module 12.

### 14. Claude Code (34 rules) — Not applicable

Scans the September 2026 Claude Code surface: settings keys, the
hooks schema, skill and subagent frontmatter — including bypass
permission modes, frontmatter hooks that auto-allow, inline MCP
servers, wildcard tool grants, and sandbox escapes.

SanRemes does not run Claude Code. The portable ideas are covered
elsewhere: settings are validated where they are read, skill
manifests are validated (module 9), and there is no frontmatter hook
mechanism to audit.

### 15. Harnesses (25 rules) — Not applicable

Scans other harness configs (Copilot agent shell with remote MCP,
MCP tools granted wholesale, and similar).

SanRemes does not install into other harnesses. The one portable
idea — never grant an MCP server's tools wholesale — is in the module
4 checklist.

## What this page is not

It is not a scan report: nothing here was run against a live setup,
and no grade is computed. The repo scanner is binary by design (exit
0/1 in the pre-push check); the A–F grading AgentShield computes was
deliberately not ported. Auto-fix was deliberately not ported either:
SanRemes never rewrites user configuration on its own.
