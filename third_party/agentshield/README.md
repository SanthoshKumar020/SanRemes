# AgentShield (affaan-m/agentshield) — attribution

Source: https://github.com/affaan-m/agentshield — MIT License,
Copyright (c) 2026 Affaan M, v1.6.0 (verified 2026-11-29). The full
license text lives upstream; no AgentShield code, rule file, or script
is copied into this repo.

AgentShield is a security scanner for Claude Code setups: it reads a
Claude Code configuration (settings, hooks, MCP servers, skills,
subagents) and grades it A–F against 268 rules in 15 modules. It scans
Claude Code paths, so SanRemes does not plug the scanner in as-is.
Instead SanRemes adapts its rule patterns to its own config layout.
The full module-by-module mapping is in
`docs/security/agentshield-rules.md`.

## What was adapted

### Secret patterns — `scripts/secret-scan.mjs` + `secret-scan.test.mjs`

Seven provider-key patterns from AgentShield's secrets module, rewritten
in this repo's own style, with a fixture guard the upstream scanner does
not need (SanRemes's tests constantly use fake provider keys):

- `anthropic-api-key`, `openai-api-key`, `openai-legacy-api-key`,
  `xai-api-key`, `linear-api-key`, `cloudflare-api-token`,
  `aws-secret-key`

A matched value that names itself a fixture (`test`, `fake`, `example`,
`placeholder`, `dummy`, `mock`, `sample`, `demo`), or that is
non-random (one character repeated, a counting sequence), is skipped;
everything else is flagged and needs a named allowlist entry. The
allowlist (`scripts/secret-scan-allowlist.json`) gained 19 entries for
test fixtures and example values that the new patterns catch. The full
repo scan is clean: exit 0, 130 findings, all allowlisted.

### Rule mapping — `docs/security/agentshield-rules.md`

Every one of the 15 modules mapped to its SanRemes equivalent: what is
already enforced (permission broker, secret scan, skill-manifest
validation, computer-use gate), what is documented as a checklist
(MCP server configs live in the user's data directory, never in the
repo, so they are not scanned), and what does not apply (the
Claude Code / Codex / Hermes harness modules — SanRemes runs none of
those runtimes).

## What was deliberately NOT included

- **The `ecc-agentshield` npm package** — never added as a dependency.
  It scans Claude Code configs; SanRemes has its own repo scanner and
  its own permission broker. No evaluation of the package beyond the
  rule-pattern port above was done.
- **Grading (A–F / 0–100)** — SanRemes's secret scan is a binary gate
  (exit 0/1) by design, wired into the pre-push check. No score is
  computed.
- **Auto-fix** — AgentShield can rewrite configs to fix findings.
  SanRemes never rewrites user configuration on its own; findings are
  reported and the person fixes them.
- **Secret patterns not adopted:** base64-obfuscation and
  URL-embedded credentials (too noisy for a repo scan — docs and
  fixtures carry both shapes legitimately); hardcoded internal IP:port
  (a repo full of loopback fixture addresses).
- **The harness modules** (Claude Code, Codex, Hermes, harness
  adapters) — different runtimes; only the portable ideas are in the
  mapping doc.
