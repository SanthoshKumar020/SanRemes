# Awwwards audit skill import — SandroHub013/awwwards-skill

Branch `awwwards-audit-skill`, from master at `3a110eae` (v0.1.36). Upstream is
[SandroHub013/awwwards-skill](https://github.com/SandroHub013/awwwards-skill)
(MIT, 58 stars, 19 references, 8 demo sites). Nothing upstream was copied:
the skill below was written fresh for SanRemes, in SanRemes's skill format,
and re-routed to fixture verification instead of upstream's live-URL audit.
The upstream repo was cloned to `~/workspace/awwwards-skill-upstream` for
study only; no file from it is in this repo.

## Adapted (audit-only)

| Skill | What it is |
|---|---|
| `awwwards-audit` | The Awwwards jury rubric (Design 40 / Usability 30 / Creativity 20 / Content 10, thresholds, self-scoring sheet) from upstream `references/01-scoring.md`; the real-browser audit procedure from `references/15-audit.md`; the score killers from `references/14-anti-patterns.md` (RED disqualifiers first, then design/motion/technical/content failures, plus the 5-minute pre-flight). Report format: measured numbers first, per-criterion score with evidence, three highest-leverage fixes with expected point movement, predicted score after fixes, verdict. |

## The one adaptation that matters

Upstream audits a live public URL with `chrome-devtools-axi` (throttled cold
load, breakpoint sweep, keyboard and reduced-motion passes). SanRemes
verifies against an isolated fixture only — never the person's live app or
data, and never a public site — and the packaged app cannot rely on a system
Chrome DevTools wrapper. So the skill:

- audits the fixture build (launched via `scripts/control-sanremes.ts
  launch`, driven through SanRemes's browser steps), and refuses a live-URL
  audit, offering the fixture audit instead;
- reads LCP/CLS/INP from the page's own performance data in the browser and
  treats Lighthouse as optional (run only if the environment provides it);
- keeps the hard rule from upstream — never report a number you did not
  measure — and adds SanRemes's version of it: a metric the surface cannot
  expose is reported as unmeasured, never guessed, and unmeasured is not a
  pass.

## Skipped (16 references + build phases)

The user picked audit-only, so none of the build method was taken: concept,
art direction, typography, colour and layout, motion, stack, scroll,
WebGL, transitions, interactions, performance, accessibility, responsive,
submission, video, deepdive, scroll-scrub (`references/02–13, 16–19`). The
performance, accessibility and responsive references were consulted only
for the budget numbers already in the audit (LCP < 1.5s, CLS < 0.05,
INP < 100ms, 60fps, 44px tap targets, WCAG contrast 4.5:1).

## Verification

- `skills/awwwards-audit-skills.test.ts` (manifest, frontmatter, discovery,
  slash command, mount phrasing, audit-only invariants: fixture-routed, no
  `chrome-devtools-axi`, no live example URL) run focused on this VM.
- No live-browser run was possible here: the skill audits a fixture build
  through SanRemes's browser steps, which need a running app. The user must
  verify on his laptop by asking a bot to audit a site it just built.
