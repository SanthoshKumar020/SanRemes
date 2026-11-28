---
name: team-agent-orchestration
description: "Run team-based orchestration for agent squads: work items with owners and scope, agent Kanban state, branch isolation, and merge gates. Use when coordinating multiple agents in parallel, or when agent fan-out is producing output but not mergeable product."
---

# Team Agent Orchestration

Use this skill when agents are being managed like a team rather than a
single assistant. The purpose is to make team-based orchestration reliable:
clear work items, explicit ownership, visible state, and merge gates.

Source: adapted from ECC's team-agent-orchestration skill
(https://github.com/affaan-m/ECC), MIT license. The operating model and
the Kanban columns are kept; the harness-specific surfaces (Zellij, tmux,
Hermes, Devin, desktop control panes) are dropped — SanRemes coordinates
subagents with narrow contracts and handoffs, not terminal multiplexers.
The wording is SanRemes's own.

## When to use

- The task spans multiple agents, tools, branches, or worktrees.
- The person mentions team orchestration, agent Kanban, squad,
  conductor, or multi-agent work.
- A project needs shared workflow state across people and agents.
- Existing agent fan-out is producing output but not mergeable product.

## Operating model

Treat every agent as a teammate with a narrow contract:

- **Owner** — the person or agent accountable for the work item.
- **Scope** — files, branch, tool surface, and forbidden areas. Scope is
  written down before the agent starts, not discovered after it touches
  the wrong file.
- **State** — backlog, ready, running, review, blocked, merged, or
  archived.
- **Evidence** — tests, screenshots, logs, review notes, or eval reports.
  A work item without evidence is not done.
- **Merge gate** — the exact condition that allows integration. The gate
  is named before the work starts.

## Agent Kanban

Use agent Kanban when work must be visible across sessions.

| Column | Meaning | Exit criteria |
| --- | --- | --- |
| Backlog | Candidate work item, not yet shaped | Acceptance criteria written |
| Ready | Shaped and assignable | Owner and branch assigned |
| Running | Agent is actively working | Handoff artifact and changed files exist |
| Review | Work is complete but not merged | Tests, diff review, and risk check pass |
| Blocked | Needs external input or failed gate | Blocker has owner and next action |
| Merged | Integrated into mainline | Merged or main updated |
| Archived | No longer relevant | Reason recorded |

Each card carries: the work item, its owner, its scope, its state, its
evidence, and its merge gate. A card missing any of those is not ready to
move.

## Rules

- One agent, one work item, one branch. An agent that touches two items
  at once produces a merge nobody can review.
- Agents never merge their own work. A merge needs a review by someone —
  person or another agent — who did not write the change.
- A blocked item gets an owner and a next action within the same turn it
  blocks. "Blocked" with no next action is just "forgotten".
- The merge gate is checked by reading the evidence, not by asking the
  agent whether it is done. An agent's self-report is a claim, not proof.
- Parallel agents share nothing but the contract. If two agents must
  coordinate mid-flight, they do it through the coordinator's handoff,
  not by editing each other's files.
