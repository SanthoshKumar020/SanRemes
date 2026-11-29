# axstream patterns, mapped to SanRemes

axstream (milind-soni/axstream, MIT, v0.3.1) is a macOS-only
computer-use accelerator: a coding agent does a UI task once, axstream
saves it as a small plain-text macro (one JSON object per line), and
every later run replays it in ~100ms per action, verified — or refuses
honestly. It is Python, built on the cua-driver daemon and Apple
Vision, and needs macOS. SanRemes ports none of its code. This page
maps each of its patterns to SanRemes's saved-steps feature, marking
honestly what exists today and what is still a gap. The runnable form
of the verify gate is the **terminal assert** in
`server/saved-steps/rules.ts` (`buildRecipe`) and
`server/saved-steps/replay.ts` (`runSteps`).

Attribution: source https://github.com/milind-soni/axstream — MIT
License, Copyright (c) 2026 Milind Soni. The spec itself (`SPEC.md`)
is CC BY 4.0. No code is copied; the patterns below are SanRemes's own
restatement, and the terminal assert is SanRemes's own implementation
of axstream's gate idea.

## The shape

```
You: "Open TextEdit and type hello world"
  Record once — the agent does it; the journal records every call
  Verify before storing — every element must resolve in the journal,
    or the recipe is refused with a named reason
  Replay — each step re-resolves against the live tree before acting
  Terminal assert — the window the task ended in must still be there,
    or the replay reports failure instead of claiming success
```

## Pattern map

### 1. Macro flywheel (record once, replay fast) — Exists

axstream: a macro is a plain-text `.axstream` file — a one-line JSON
header, then spec ops, one JSON object per line. The first run is
agent-speed; every run after is ~100ms per action, deterministic, with
zero model calls. Claimed 34–78× faster than native computer use at the
execution layer.

SanRemes: saved steps (`server/saved-steps/`) are the same flywheel.
A request the person sent is recorded once as a recipe
(`RecipeStore`, `saved-steps.json`), then replayed by `runSteps`
without the engine. Differences: recipes are JSON in a per-bot file,
not plain-text JSONL files a person can diff or hand-edit; there are no
slots (`{slot_name}` placeholders with examples); and there is no
`axstream bench` / run ledger reporting p50/p95 per op.

### 2. Verify-before-store gate — Exists, with a new terminal assert

axstream's governing rule, after PreAct (arXiv 2606.17929): "store the
program you run, and never keep one you have not checked." Ungated
cached replay collapses — a macro can replay to full coverage, report
success, and solve nothing (their example: a Notes macro reported 11/11
while typing into the wrong note).

SanRemes already had the first half: `buildRecipe` verifies every
element resolves in the recorded journal before storing, and refuses
with a named reason when it cannot — stale element, unknown target,
ambiguous element, unlabelled element, partial tree, pixel or drag,
extra arguments, unknown tool. A recipe that cannot prove its targets
is never stored.

What was missing was the outcome proof, and this build adds it: the
**terminal assert**. When the journal shows a window observation after
the last action, `buildRecipe` records that window (app + title) on the
recipe as `terminal`. At replay, after the last step succeeds,
`runSteps` re-resolves that window against the live computer; if it is
gone, the replay fails with `tool: "assert"` and the recipe is forgotten
(the same rule as any failed replay), instead of reporting done. A
recipe with no post-action observation carries no terminal assert and
replays as before — the absence is honest, not a silent pass.

### 3. Terminal assert as outcome proof — Exists now, narrowly

axstream: every macro ends with an assert that only passes when the
task actually happened — `{"op":"assert","target":{"text":...}}` — and
a macro without a terminal assert "cannot be verified, only stored
unverified". The gate refuses risky macros to auto-verification, uses
fresh slot values (never the captured first-run value), and stamps the
header with a content hash + timestamp + blind-step count; editing the
actions invalidates the stamp (`stale`).

SanRemes: the terminal assert checks the **window** (app + title), not
an element or typed content — a window title is the strongest outcome
signal the journal reliably holds after an action. It catches the
wrong-window class (typing into a note whose title differs from the
recorded one) and the vanished-window class. It does not catch a
wrong-field-inside-the-right-window. There is no stamp: recipes are
immutable once saved (no edit path), so there is nothing to go stale,
and no slot freshness rule: a recipe replays the person's own words
from the request it was saved from, and `recipeFitsRequest` refuses a
replay whose words do not match. Risky work is handled more strictly
than axstream: SanRemes refuses final, can't-undo actions
(send, delete, buy, pay, post, submit, order, transfer, publish) and
secret fields at record time (`unsafeStep`), so they are never stored
at all — there is nothing to refuse to auto-verify.

### 4. Verified click ladder — Gap after rung 1

axstream: clicks resolve through four rungs — AX element, OCR text
anchor, visual patch anchor, window-relative pixel — each progress line
reports which rung ran (`via`), and the summary lists
`unverified_steps`. A wildly different window refuses rather than
clicking blind; ambiguous patch anchors refuse to learn.

SanRemes has rung 1 only, at both ends: `buildRecipe` resolves every
element against the recorded snapshots, and `resolveStepSoon` resolves
it again against the live tree before acting (whole tree required,
unique match required, 3s retry for a missing target). Rungs 2–4 do
not exist: there is no OCR text anchor (that would need a new
dependency — Apple Vision on macOS, something else elsewhere — and none
was added), no patch anchor (needs OpenCV plus a capture flow), and
window-relative pixels are deliberately refused at record time
(`pixel-or-drag`). There is no `via` reporting and no
`unverified_steps` summary. A step whose AX target cannot resolve
fails honestly with a named error instead of falling through to a
blinder rung — which is the same refusal posture, with fewer rungs
under it.

### 5. Screen-as-text perception — Gap

axstream: `see.py` turns a window into text with pixel coordinates in
~200ms (on-device OCR), replacing screenshot-plus-vision reasoning for
the perceive step; `find` locates one control and returns a click-ready
target; `check` verifies an outcome without a verification screenshot.
OCR coordinates live in the same pixel space the clicker uses, so a
`find` result flows straight into a click.

SanRemes: perception is the accessibility tree (`get_window_state`),
plus `screen-words.ts`, which names final actions and secret fields
from screen text at record time. There is no OCR layer, no
`screen_text` / `find` / `check` primitive, and no coordinate-space
sharing between perception and clicking — clicks go through element
tokens, never pixels.

### 6. Risk classes — Exists as a pattern

axstream: any act may carry `"risk":"risky"` to mark a hard-to-undo
action; a runtime may gate risky actions behind confirmation or refuse
them, and `--no-risky` refuses them all. Unmarked actions default to
`safe`.

SanRemes: the seam is the permission broker plus two checks. At record
time `unsafeStep` refuses final-action and secret-field steps outright.
At replay time every step asks approval (`StepApproval.ask`) before
acting, and the person can decline any single step. There is no `risk`
field on a step — the refusal happens earlier, at save time, rather
than as a runtime gate.

### 7. Late binding + line-as-commit-unit — Exists (binding), N/A (lines)

axstream: targets resolve against the live screen at the moment of
execution, not against the planning observation; a line either arrives
whole or never executes; no dedup (repetition is meaningful);
`observe` / `assert` / `done` bound the speculation horizon.

SanRemes: late binding exists — `resolveStepSoon` resolves app, window
and element against the live computer at replay time, retries a missing
target for 3s, and refuses an ambiguous one. Line-as-commit-unit does
not apply: recipes are stored JSON, never streamed, so there is no
half-generated action to guard against. The speculation horizon is
bounded differently: a replay asks approval per step and stops at the
first declined or failed step.

### 8. Task-family dedup by shape — Exists differently

axstream: `signature()` hashes a macro's action shape (ops, targets,
key chords) with values blanked; two macros doing the same thing under
different names collide, and the store upserts — the superseded file
moves to `.archive/` instead of rotting alongside its twin.

SanRemes: `RecipeStore.save` upserts by request key — the same words
save one recipe, and a new save of the same request replaces the old
one. There is no shape hash, so two differently-worded requests that do
the same thing keep two recipes, and there is no archive: the replaced
recipe is gone, not kept.

### 9. Soft rungs / honest refusal — Exists as posture

axstream: every optional capability (OCR, patch matching) degrades
gracefully when its dependency is missing, and refusals (ambiguous
patch, unverifiable window, risky auto-verify) are explicit, not silent
fallbacks.

SanRemes: the same posture, end to end. `buildRecipe` returns a named
refusal instead of a lossy recipe; `resolveStep` returns a named error
instead of a blind click; `fallbackNote` quotes the failed step and the
computer's own words back to the person, and says the screen may
already be partly changed. What does not exist here is anything to
degrade *from*: the OCR and patch rungs were never built, so there is
no soft failure path for them — only the honest refusal when the AX
rung cannot resolve.

## What is macOS-only and cannot transfer

axstream as shipped is macOS-only, and SanRemes does not import any of
it: the cua-driver daemon (the one prerequisite for live execution);
Apple Vision OCR via pyobjc; the macOS accessibility tree
(`AXUIElementPerformAction`, `click(pid, window_id, element_index)`);
iPhone Mirroring; the AxstreamKit Swift runner; the Claude Code / Codex
install wiring. Saved steps are likewise macOS-only in v1
(`here()` is true on darwin only, whatever the setting says) — the
gate and the ladder patterns above are the portable part, not the
driver.
