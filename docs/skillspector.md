# SkillSpector — the pre-install skill gate

SkillSpector is NVIDIA's static scanner for agent skills: it reads a
skill's files for prompt injection, exfiltration, privilege
escalation, supply-chain and MCP tool-poisoning patterns, and checks
its dependencies against OSV.dev for known CVEs. SanRemes runs it
before a skill is installed or enabled, and gates enablement on its
verdict. The gate lives in `server/skillspector.ts`; the scan record
lives in the skill manifest's `skillspector` field.

Upstream: <https://github.com/NVIDIA/skillspector> (Apache License,
Version 2.0). Attribution in `THIRD_PARTY_NOTICES.md`. No upstream
code is included; the scanner is invoked as an installed program and
never installed by SanRemes.

## Where the gate runs

- Installing a skill (Bot Settings → Skills, the skill library, a
  skill template): the skill is scanned as soon as it lands.
- Enabling a skill whose last scan found something or never ran: it
  is scanned again first, so a fixed skill clears the gate.
- Approving a library skill: same re-scan.
- The welcome flow's setup import: each skill brought in is scanned.

## What the verdict means

| SkillSpector says | SanRemes records | What happens |
| --- | --- | --- |
| `SAFE` | `clean` | The skill enables normally. |
| `CAUTION` | `findings`, not blocking | A one-line warning is shown with the skill; it enables normally. |
| `DO_NOT_INSTALL` | `findings`, blocking | The skill installs disabled and **cannot be enabled** until its findings are fixed and it is imported again. |
| Scanner not installed | `unscanned` | A warning is shown and the install goes through. A missing Python tool never silently blocks a person. |
| Scan failed or timed out | `error` (no record kept) | The install goes through; the failure is reported, not hidden. |

The warning line travels with the skill in Bot Settings → Skills, so
nothing about the gate needs a new screen.

## Install — on the person's own computer only

SkillSpector needs Python 3.12 or 3.13. Install it with uv, from the
upstream repo:

```sh
uv tool install --python 3.13 git+https://github.com/NVIDIA/skillspector.git
```

or from PyPI:

```sh
pip install skillspector
```

Confirm it is on the path with `skillspector --help`. SanRemes never
installs it itself.

## `--no-llm` is the default, and the only mode SanRemes uses

The gate always runs `skillspector scan <skill> --no-llm --format
json`. That needs no API key and no LLM provider: the scan is static
analysis, the skill's contents stay on the computer, and nothing is
sent to a model. The CVE lookup sends dependency names and versions
to OSV.dev.

## Limits — read these before trusting a clean result

- Static analysis only. SkillSpector never executes the skill, so it
  cannot catch behaviour that only appears at run time.
- It can miss hidden instructions in skill text, non-English content,
  images, and compiled or encrypted code.
- A clean result is not permission to give a skill broad access. It
  complements the existing skills/security-scan checkout audit; it
  does not replace it, and it is not a sandbox.
- A scan takes up to 120 seconds; a skill that takes longer is
  reported as a failed scan, not as clean.
