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

## Full import (user corrected pick 2 → 1, 2026-12-03)

Branch `awwwards-audit-skill` continued. The audit skill stays as-is — it
is the audit entry point. The full `awwwards` skill adds the 8-phase build
method (concept → art direction → signature moment → build → craft →
hardening → self-score → submission) from upstream `SKILL.md` plus
references `02–13, 16–19`, adapted fresh under
`skills/awwwards/references/` (same numbering as upstream). Phase 6 points
at the existing `awwwards-audit` skill instead of duplicating the rubric,
audit procedure or anti-patterns, so `01-scoring.md`, `14-anti-patterns.md`
and `15-audit.md` are deliberately absent from the `awwwards` references
directory (asserted in the test).

### Adapted (full skill)

| What | Notes |
|---|---|
| `awwwards` SKILL.md | 8 phases, scoring reality, non-negotiables, reference map, verification rule. Page probes go through the CDP evaluate surface (`server/browser/cdp/evaluate.ts`) via the browser steps. |
| References 02–13, 16–19 | Concept, typography, color/layout, motion, stack, scroll, WebGL, transitions, interactions, performance, accessibility, responsive, submission, video, deepdive, scroll-scrub. The deepdive's evidence collection is public-web research (fetch page text, stack fingerprints); the fixture-only rule governs verification of the user's own app, not studying someone else's published site. The scroll-scrub segment pattern keeps its attribution to oso95/scroll-world (MIT). |
| Starter template (`assets/templates/starter/`) | `index.html`, `main.js`, `styles.css` written fresh from the documented practices (tokens, single gsap ticker driving Lenis, real-progress skippable preloader, SplitText after `fonts.ready`, one reveal with already-in-view guard, reduced-motion safety net). Example copy and the "Northwind Studio" name are scaffolding and must be replaced; the templates README says so. Runs from CDN import maps for the fixture prototype; production installs via npm. |
| Pre-flight checklist (`assets/checklists/pre-flight.md`) | Concept/design/motion/performance/accessibility/responsive/technical/submission boxes, rewritten from the references. |

### Skipped

| What | Why |
|---|---|
| Upstream `webgl-hero/gl.js` (DOM-synced WebGL layer) | A per-site layer (quads and shaders tuned to the concept), not a generic drop-in. Rewriting ~300 lines of Three.js fresh without a live WebGL run to verify it would ship unverified GPU code; the full pattern is documented in `references/08-webgl.md` and the layer is written per site from it. |
| Upstream `references/inspiration/` cards (forms.md, microsoft-windows.md) | Analyses of specific sites, not doctrine. Adapting them would mean re-running the deep dive, which needs live-site access; the card format itself is documented in `references/18-deepdive.md` and new cards are written by running it. |
| Duplicated audit content (01/14/15) | Lives in `awwwards-audit`; Phase 6 delegates to it. |

### Verification (full skill)

- `skills/awwwards-skills.test.ts` (manifest, frontmatter, discovery, slash
  command, mount phrasing, all 8 phases present, Phase 6 delegates to
  `awwwards-audit`, all 16 references present with no `chrome-devtools-axi`
  or live example URL, no duplicated audit references, starter template
  present and pointed at) run focused on this VM, plus
  `server/skills-library.test.ts` and `shared/skill-validate.test.ts`
  focused, and `oxlint --deny-warnings` clean on the new files.
- `node --check` on the starter `main.js` (ESM) as a syntax check.
- No live-browser run was possible here: the starter template is unrun, and
  the skill's build-then-audit loop needs a running app on the user's
  laptop. First real check: have a bot build a site from the starter in the
  fixture and run `awwwards-audit` on it.
