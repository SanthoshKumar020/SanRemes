---
name: game-adr
description: "Record an architecture or technology decision (engine choice, plugin, library, save format, networking approach) as a short decision record with real alternatives, so future-you does not re-litigate settled choices."
---

# ADR (architecture decision record)

Keep ADRs short. One page. They exist so future-you does not re-litigate
settled choices.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its decision-record shape (numbered file, alternatives, decision
and reason, consequences, verified claims) is followed here; the Claude
Code command it assumed is replaced with plain conversation.

## When to use this skill

- Choosing between technical options (engine, plugin, library, save
  format, networking approach, config format).
- A significant decision was just made in conversation and needs writing
  down.

## The workflow

1. List `docs/adr/` and pick the next number (`NNNN`, four digits). Copy
   `docs/adr/0000-template.md` to `docs/adr/NNNN-short-title.md`.
2. Fill it in from the conversation. Do not invent context. Ask for what
   is missing.
3. **Options:** at least two real alternatives plus "do nothing". Pros and
   cons in plain terms.
4. **Decision** and the single most important reason. **Consequences:**
   good, bad, and what would make us revisit.
5. Mark every factual claim about tools or engines **verified** or
   **unverified** in Notes. Grade sourced claims by how well they are
   backed — see `docs/game-dev/evidence-ledger.md`.
6. If it supersedes an earlier ADR, update that ADR's status line.
7. Reference the ADR number in `docs/ARCHITECTURE.md`: in the Key systems
   row it affects, or else in the section it changes (for example "State
   and save data: JSON, see ADR-0003").

## Rules

- A decision without its alternatives written down is a guess with a
  filing system. Write the alternatives.
- Adding a tool, server or editor plugin gets an ADR entry (what, why,
  how to disable) and a note in the engine docs on how to start it, so a
  tester is not stuck.
- Record the move when the project steps up in technique — for example
  moving from a state machine to a behaviour tree or utility AI, or
  adopting a paid generation service. Say why in one line.
