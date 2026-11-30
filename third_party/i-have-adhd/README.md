# i-have-adhd (ayghri/i-have-adhd) — attribution

Source: https://github.com/ayghri/i-have-adhd — MIT License. The full
licence text lives upstream (the repository carries a LICENSE file; it is
not copied here). Verified live 2026-11-30: MIT, 63,053 stars.

i-have-adhd is a skill for coding assistants that stops the model from
burying the answer: action first, numbered steps, no preamble or recap.
SanRemes adopts its ten output rules as the default output style for
every bot in `server/default-behaviour.ts`, following the rule list in
`skills/i-have-adhd/SKILL.md` (lead with the next action, number
multi-step tasks, end with one concrete next step, suppress tangents,
restate state every turn, specific time estimates, make wins visible,
matter-of-fact errors, cap lists to 5 items, no preamble/recap/closers).

The rules are loosely based on *The Adult ADHD Tool Kit* by J. Russell
Ramsay and Anthony L. Rostain, adapted for how an LLM should respond.
