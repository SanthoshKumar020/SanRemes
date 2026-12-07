---
name: safety-guard
description: "Guard against destructive operations with three modes: Careful intercepts dangerous commands for confirmation, Freeze locks writes to one directory, and Guard combines both. Use when working on production systems, running agents autonomously, or during migrations, deploys, and data changes."
---

# Safety Guard — Prevent Destructive Operations

Three modes of protection. They are instructions the agent follows, not
enforced blocks: the agent applies these rules to itself, and a person
still confirms the dangerous step.

Source: adapted from ECC's safety-guard skill
(https://github.com/affaan-m/ECC), MIT license. The three modes are kept;
SanRemes's approval cards are the confirmation step. The wording is
SanRemes's own.

## When to use

- When working on production systems.
- When agents are running autonomously.
- When you want to restrict edits to a specific directory.
- During sensitive operations: migrations, deploys, data changes.

## Mode 1: Careful mode

Before it runs a destructive command, the agent stops and warns:

```text
Watched patterns:
- rm -rf (especially /, ~, or project root)
- git push --force
- git reset --hard
- git checkout . (discard all changes)
- DROP TABLE / DROP DATABASE
- docker system prune
- kubectl delete
- chmod 777
- sudo rm
- npm publish (accidental publishes)
- Any command with --no-verify
```

When detected: show what the command does, ask for confirmation, suggest
a safer alternative. In SanRemes the confirmation is an approval card —
the command does not run until the person approves that exact command. A
card approved for one command never covers a different one.

## Mode 2: Freeze mode

Lock file edits to a specific directory tree, for example: "freeze edits
to `src/components/`". While frozen, the agent refuses any write outside
the tree and says so, instead of silently writing elsewhere. A freeze is
lifted only by the person who set it, in words — never by the agent
deciding the freeze is done.

## Mode 3: Guard mode

Both at once: careful interception of destructive commands, plus edits
locked to one directory tree. Use this for migrations and deploys, where
the blast radius matters most.

## Rules

- A destructive command is never run on the strength of an earlier
  approval for a different command. Each one gets its own card.
- A pattern the agent does not recognize is treated as destructive until
  a person says otherwise. Guessing wrong here deletes data.
- After a destructive operation, verify the result before continuing:
  the file is gone, the table is dropped, the deploy is live. Do not
  report success from the command's exit code alone.
