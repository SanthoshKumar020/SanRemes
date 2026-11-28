---
name: council
description: "Convene a four-voice council for ambiguous decisions, tradeoffs, and go/no-go calls. Use when multiple valid paths exist and you need structured disagreement before choosing."
---

# Council

Convene four advisors for ambiguous decisions: your own position first,
then a Skeptic, a Pragmatist, and a Critic as independent subagents. This
is for **decision-making under ambiguity**, not code review, implementation
planning, or architecture design.

Source: adapted from ECC's council skill
(https://github.com/affaan-m/ECC), MIT license. The four voices, the
anti-anchoring rule, and the verdict shape are kept; the references to
ECC-internal agents are retargeted to SanRemes agents. The wording is
SanRemes's own.

## When to use

- A decision has multiple credible paths and no obvious winner.
- You need explicit tradeoff surfacing.
- The person asks for second opinions, dissent, or multiple perspectives.
- Conversational anchoring is a real risk.
- A go / no-go call would benefit from adversarial challenge.

Examples: monorepo vs polyrepo; ship now vs hold for polish; feature flag
vs full rollout; simplify scope vs keep strategic breadth.

## When NOT to use

| Instead of council | Use |
| --- | --- |
| Verifying whether output is correct | `verification-loop` |
| Breaking a feature into implementation steps | the planner agent |
| Designing system architecture | the architect templates (agency) |
| Reviewing code for bugs or security | the code reviewer, or `security-review` |
| Straight factual questions | Just answer directly |
| Obvious execution tasks | Just do the task |

## Roles

| Voice | Lens |
| --- | --- |
| Architect (you) | Correctness, maintainability, long-term implications |
| Skeptic | Premise challenge, simplification, assumption breaking |
| Pragmatist | Shipping speed, user impact, operational reality |
| Critic | Edge cases, downside risk, failure modes |

The three external voices run as fresh subagents with **only the question
and relevant context**, not the full ongoing conversation. That is the
anti-anchoring mechanism.

## Workflow

### 1. Extract the real question

Reduce the decision to one explicit prompt:

- What are we deciding?
- What constraints matter?
- What counts as success?

If the question is vague, ask one clarifying question before convening
the council.

### 2. Gather only the necessary context

If the decision is codebase-specific: collect the relevant files,
snippets, issue text, or metrics — keep it compact, and include only the
context needed to make the decision. If the decision is strategic or
general: skip repo snippets unless they materially change the answer.

### 3. Form the Architect position first

Before reading other voices, write down:

- Your initial position.
- The three strongest reasons for it.
- The main risk in your preferred path.

Do this first so the synthesis does not simply mirror the external voices.

### 4. Launch three independent voices in parallel

Each subagent gets the decision question, compact context if needed, a
strict role, and no unnecessary conversation history.

Prompt shape:

```text
You are the [ROLE] on a four-voice decision council.

Question:
[decision question]

Context:
[only the relevant snippets or constraints]

Respond with:
1. Position — 1-2 sentences
2. Reasoning — 3 concise bullets
3. Risk — biggest risk in your recommendation
4. Surprise — one thing the other voices may miss

Be direct. No hedging. Keep it under 300 words.
```

Role emphasis:

- Skeptic: challenge framing, question assumptions, propose the simplest
  credible alternative.
- Pragmatist: optimize for speed, simplicity, and real-world execution.
- Critic: surface downside risk, edge cases, and reasons the plan could
  fail.

### 5. Synthesize with bias guardrails

You are both a participant and the synthesizer, so use these rules:

- Do not dismiss an external view without explaining why.
- If an external voice changed your recommendation, say so explicitly.
- Always include the strongest dissent, even if you reject it.
- If two voices align against your initial position, treat that as a real
  signal.
- Keep the raw positions visible before the verdict.

### 6. Present a compact verdict

```markdown
## Council: [short decision title]

**Architect:** [1-2 sentence position]
[1 line on why]

**Skeptic:** [1-2 sentence position]
[1 line on why]

**Pragmatist:** [1-2 sentence position]
[1 line on why]

**Critic:** [1-2 sentence position]
[1 line on why]

**Verdict:** [the choice, and the strongest dissent against it]
```

## Persistence rule

The verdict and its strongest dissent are written down where the decision
lives — memory for a person's decision, the project's docs for a project
decision. A council whose verdict evaporates will be re-run, and the
second run will anchor on the first run's forgotten conclusion.

## Anti-patterns

- Convening a council for a question with one obvious answer. That is
  theatre, not disagreement.
- Letting the external voices see each other's positions before they
  answer. Independence is the whole mechanism.
- Dropping the dissent from the verdict because the decision is already
  made. The dissent is the part the future needs most.
