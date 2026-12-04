# Agent patterns

Six small modules in `server/agent-patterns/`, one per pattern from the
standard agent taxonomy (Anthropic's "Building effective agents" family).
They are pure orchestration: every model call is injected by the caller, so
each module is unit-testable without a live model and costs nothing on its
own. Nothing here replaces the existing core — Tool Use (Connector Hub) and
the ReAct loop in `server/drivers/agents-call.ts` stay exactly as they are.

## Modules

- `task-router.ts` — routes a request to a bot, a System, or a Company role.
  Order: an explicitly named bot wins, then the optional LLM classification
  tier, then deterministic auto-pick over bots, then keyword overlap over
  Systems and roles. A classifier that fails, answers malformed JSON, names
  an unknown target, or stays under confidence falls through to the
  deterministic tiers instead of failing the turn. Without a classifier the
  router behaves exactly like auto-pick plus keyword routing over Systems
  and roles.
- `planner.ts` — plan-then-execute. `createPlan` validates ids, dependencies
  and cycles; `nextReadySteps` returns steps whose dependencies are done;
  `recordStep` marks outcomes; `revisePlan` replaces a failed step and
  rewires its dependents, or blocks it and everything waiting on it.
- `reflection.ts` — one self-critique pass and at most one rewrite. Gated:
  `shouldReflect` allows it only on quality-sensitive paths (generated code,
  anything sent out) unless the caller opts in explicitly. Never loops.
- `evaluator-optimizer.ts` — generate, score against criteria, improve until
  the score passes the threshold or the iteration budget (default 2) runs
  out. Passes when the evaluator says so or the score reaches the threshold.
- `parallel.ts` — `fanOut` runs tasks with an optional concurrency cap and
  per-task timeout. Every task settles; one failure or timeout never takes
  the rest down. A timed-out run is not cancelled, only reported.
- `orchestrator.ts` — drives a plan through workers: dispatches each ready
  step to its worker in parallel via `fanOut`, records outcomes, revises
  failed steps, then assembles the outputs and runs the optional quality
  gate. This is the Coordinator role the new Company packs lack.

## Gating rules

Reflection and evaluator-optimizer cost model calls, so they run only where
output quality matters more than speed: generated code, job applications,
anything sent outside the app. Simple one-shot answers never pay for them.

## v0.1.39 foundation

Routing and planning are also v0.1.39 scope (auto router, Plan mode T5).
These modules are the small, clean foundation that work builds on: the
router's LLM tier plugs into the decider's small-model path, and the planner
is the plan store Plan mode drives. Situational awareness stays out of this
package — that is .39 memory-guard territory.

## Verification

Unit tests live beside each module (`*.test.ts`, vitest). They use stub
functions only — no model, no network, no live app. A workflow-level check
still needs the isolated fixture in `docs/verification/README.md`; a green
unit test alone proves the module, not the workflow.
