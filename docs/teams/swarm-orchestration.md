# Swarm orchestration, mapped to SanRemes

Claude Swarm (affaan-m/claude-swarm, MIT, v0.2.0) is a multi-agent
orchestrator for Claude Code: a strong model decomposes a task into a
dependency graph, parallel agents execute the subtasks, a quality gate
reviews the combined output, and every run is recorded as JSONL events
for replay. It is Python, built on the Claude Agent SDK, and needs an
Anthropic key — SanRemes ports none of its code. This page maps each
of its patterns to SanRemes, marking honestly what exists today and
what is still a gap, and the runnable form is the **Swarm Run**
prebuilt System (`system-swarm-run` in `server/systems/prebuilt.ts`).

Attribution: source https://github.com/affaan-m/claude-swarm — MIT
License, Copyright (c) 2026 Affaan Mustafa. No code is copied; the
patterns below are SanRemes's own restatement.

## The swarm shape

```
You: "Refactor the auth module"
  Phase 1: Decompose — strong model turns the task into a dependency graph
  Phase 2: Execute — independent subtasks run in parallel; dependents wait
  Phase 2.5: Quality gate — strong model reviews the combined output
  Phase 3: Results — summary, per-agent cost, recorded session
```

## Pattern map

### 1. Decompose into a dependency graph — Exists as a pattern

Swarm: the strongest model analyses the codebase and breaks the task
into subtasks with dependencies, topologically sorted.

SanRemes: a Chief bot does the same job for a team — it plans, then
hands subtasks to team bots. There is no formal DAG type in SanRemes;
the plan travels as the Chief's message (or as JSON in a System's
instructions). The Swarm Run System tells the Chief to write the plan
as an explicit list — each subtask with its dependencies and its
acceptance check — before any worker starts, and to refuse to start
work until the person approves the plan.

### 2. Dependency-aware scheduling — Exists as a pattern, not an engine

Swarm: a subtask starts only when its dependencies complete; waves
run in parallel.

SanRemes: team bots run in parallel in a room, and the Chief can hold
a dependent task until its dependency reports done. But nothing in
the engine enforces the ordering — it is the Chief's discipline, from
the System's instructions. A Chief that starts a dependent task early
is a prompt failure, not a scheduling failure; the trace (pattern 9)
is where it shows up.

### 3. Pessimistic file locking — Gap

Swarm: each agent locks the files it touches; a second agent that
wants a locked file waits instead of overwriting it.

SanRemes: **no file locking exists for team bots.** Two bots editing
the same file can clobber each other. The Swarm Run System works
around it by rule, not mechanism: every subtask gets a disjoint file
scope ("you own `server/routes/usage.ts` and nothing else"), and the
quality gate checks for overlapping edits. A real lock belongs in the
turn path and is not built here.

### 4. Hard budget enforcement — Exists

Swarm: a USD budget for the run; when it is exceeded, remaining tasks
are cancelled.

SanRemes: usage caps (`server/usage-caps.ts`) — daily and monthly caps
in USD and tokens, per server and per bot, with an 80% warn and hard
gates that refuse further work. A swarm run sets its budget by
naming the cap for the run; the gate, not the Chief, stops the spend.
The System tells the Chief to state the run's budget up front and to
cancel the remaining waves when the gate trips, rather than retrying
around it.

### 5. Per-agent cost tracking — Exists

Swarm: real-time cost per agent and total.

SanRemes: the usage ledger records tokens and spend per bot, per day
and per month (`server/usage-ledger.ts`, `/api/usage` per-bot
summaries). The run summary reads the ledger for the bots in the
swarm — no new tracking was built for this.

### 6. Smart model selection — Exists as config

Swarm: the strong model plans and reviews; a cheap model executes
(about 3x cheaper for focused work).

SanRemes: every bot picks its own model and engine. The Swarm Run
System names the split explicitly: the Chief and the reviewer run on
the strongest model the person has, workers run on the cheapest
model that can do the subtask. The saving is real only when the person
has both tiers available; on a free-only setup the split is the same
free model throughout, and the System says so rather than pretending
otherwise.

### 7. Quality gate — Exists as a pattern, not a gate

Swarm: after execution, the strong model reviews the combined output
for correctness, consistency, and completeness, and returns a score
and a PASS/FAIL verdict.

SanRemes: no engine gate scores a run. The equivalent is a reviewer
bot (or the Chief, in review mode) reading every worker's diff
against the plan's acceptance checks and returning a verdict in
words, with the failures listed. The verification-loop skill is the
same shape for a single change. The Swarm Run System makes the gate
explicit — the run is not done when workers finish, it is done when
the gate passes — and a failed gate sends the failed subtasks back
for one retry, not a fresh plan.

### 8. Task retry — Exists, bounded

Swarm: failed tasks retry with a configurable attempt limit.

SanRemes: the watchdog records stalled turns and the turn-resume API
re-sends the original text as a fresh turn. Retry is bounded by the
System (one retry per subtask, then the subtask is reported as
blocked) — unbounded retry is how a budget dies.

### 9. Session recording and replay — Exists as traces, not a player

Swarm: every execution is recorded as JSONL events; `replay` steps
through what each agent did.

SanRemes: turn traces (`server/usage-trace/`) record every turn with
spans, token breakdowns, and cost, and the trace viewer shows the
waterfall. That is the recording. There is no step-through replay
player: to review a run you read its traces, you do not re-watch it.
The Swarm Run System tells the Chief to point at the run's traces in
its summary, so the record is findable.

### 10. Declarative topologies — Exists

Swarm: a `swarm.yaml` names the agent types, their models and tools,
and the connections between them.

SanRemes: a saved Team (bots + Chief + rooms) with Deploy is the same
thing, and a System is the playbook that runs on it. A swarm topology
is a Team plus the Swarm Run System attached — no YAML is needed, and
none was added.

### 11. Live dashboard — Exists in part

Swarm: an htop-style dashboard showing agent progress, tool use,
cost, and file conflicts in real time.

SanRemes: the Needs You page, running tasks, and handoff status show
who is working on what. There is no per-agent live progress board and
no file-conflict display (see pattern 3).

## What was not built

- No orchestrator code, no DAG type, no scheduler, no file locks, no
  replay player, no dashboard. Those are engine work, not a doc.
- No YAML topology format. Teams + Systems already cover it.
- The Swarm Run System is instructions only: it makes the Chief
  behave like a swarm orchestrator, inside the limits above. Where
  SanRemes lacks the mechanism (file locks, an enforcing scheduler,
  a scoring gate), the System says so in its own text rather than
  pretending the discipline is enforced.
