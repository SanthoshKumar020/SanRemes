---
name: awwwards
description: "Design and build websites to Awwwards jury standard (Site of the Day / Developer Award / Mobile Excellence): concept and art direction, type and colour systems, motion choreography, GSAP + Lenis scroll spines, Three.js/WebGL, page transitions and preloaders, performance budgets, accessibility, mobile excellence, self-scoring and submission. Use when the user wants an award-winning, high-craft, 'agency-grade' or 'awwwards-level' site — a portfolio, studio, brand, launch or landing page that must look and feel premium — or a signature scroll/WebGL/motion experience. To score or audit an existing site, use awwwards-audit."
---

# Awwwards-standard websites

Build sites that a working-designer jury would score **7.0+**. Awwwards is
not a style — it is a scoring system, and this skill encodes that system as
a build method. The audit half lives in a separate skill: `awwwards-audit`
(rubric, real-browser audit procedure, score killers). This skill builds;
`awwwards-audit` judges.

Adapted from SandroHub013/awwwards-skill (MIT). "Awwwards" is a trademark
of Awwwards S.L.; this is an independent, unofficial reference, not
affiliated with or endorsed by Awwwards.

## When to use this skill

- The user wants an award-winning, high-craft, "agency-grade" or
  "awwwards-level" site: a portfolio, studio, brand, launch or landing page
  that must look and feel premium.
- The user wants a signature scroll, WebGL or motion experience.
- The user asks to upgrade an existing site toward Awwwards standard.
- The user asks to submit a site to Awwwards (Phase 7 only, after Phase 6
  passes).

## The scoring reality (memorize this)

| Criterion | Weight | What it actually measures |
| --- | --- | --- |
| Design | 40% | Visual hierarchy, typography, color intent, spacing, detail consistency across *every* page |
| Usability | 30% | Navigation clarity, speed, responsiveness, accessibility, Core Web Vitals |
| Creativity | 20% | Concept, one unforgettable idea, original interaction |
| Content | 10% | Real copy, real photography, art direction integrated with content |

Thresholds: **Honorable Mention ≥ 6.5** (jury *and* user vote). **Site of
the Day** = highest of the day. **Developer Award** = SOTD sites re-scored
by a developer jury, needs **> 7**. Minimum 18 jurors, 3 outlier scores
dropped, 5-day window, 3 months of eligibility from approval.

Two consequences that drive every decision in this skill:

1. **Design + Creativity = 60%, but Usability = 30% alone kills you.** A
   gorgeous site at 5s load and broken on iPhone scores below a clean fast
   one. Usability is a *design constraint*, not a QA phase.
2. **You need ONE signature moment, not twenty effects.** Every recent SOTD
   has a single interaction people describe out loud. Scattered effects read
   as noise and cost points in Design *and* Usability.

## Verification rule

SanRemes verifies against an isolated fixture, never the person's live app
or data, and never a public site. Launch the fixture first:

```sh
node --experimental-strip-types scripts/control-sanremes.ts launch
```

Serve the site from that fixture and drive it through SanRemes's browser
steps (the Computer feature). The full procedure lives in
`docs/verification/README.md`; follow it rather than inventing a shortcut.
Where a reference below says "evaluate in the page", run the JavaScript in
the fixture page through the CDP evaluate surface
(`server/browser/cdp/evaluate.ts`) via the browser steps. Never report a
number you did not measure: a metric the surface cannot expose is
unmeasured, never guessed, and unmeasured is not a pass. Phase 6 hands the
finished build to `awwwards-audit` for the full measured pass.

## Workflow

Do not skip phases. Do not start coding at phase 3 without 0–2 written down.

### Phase 0 — Brief & concept

Establish: what is this site *about*, what is the one idea, who is the
audience, what is the emotional register (brutal / editorial / kinetic /
quiet-luxury / retro-tech / organic). Write a one-sentence **concept
statement** — if the site cannot be described in one sentence that is not
"it has cool animations", it will not win. Read
`references/02-concept.md`. To mine an awarded site for transferable
reasoning first, use `references/18-deepdive.md`.

### Phase 1 — Art direction system

Type scale, font pairing, color roles, grid, spacing rhythm, imagery
direction, motion language. Produce tokens *before* markup. Read
`references/03-typography.md`, `references/04-color-and-layout.md`,
`references/05-motion.md`.

### Phase 2 — Signature moment

Choose exactly one hero idea and specify it precisely (trigger, phases,
timing, fallback, mobile version, reduced-motion version). Everything else
in the site supports it and stays quieter. Read `references/05-motion.md`
§Signature moment.

### Phase 3 — Build

Pick the stack from the decision matrix, install the scroll spine, then
build sections. Read `references/06-stack.md`, `references/07-scroll.md`,
and — only if the concept needs 3D — `references/08-webgl.md`; if the
concept is video-led (reels, post-production), `references/17-video.md`; if
the concept is a scroll-driven camera flight, `references/19-scroll-scrub.md`.
Starter code: `assets/templates/starter/` (a working skeleton that encodes
the doctrine — take the architecture, supply your own concept, fonts,
content, imagery and signature moment).

### Phase 4 — Craft pass

Preloader, page transitions, cursor, hover states, empty/error states,
focus states, 404, favicon, OG image, copy polish. Read
`references/09-transitions.md`, `references/10-interactions.md`. This is
where 6.5 becomes 7.5.

### Phase 5 — Hardening

Performance budget, Core Web Vitals, accessibility, responsive /
mobile-excellence, cross-browser. Read `references/11-performance.md`,
`references/12-accessibility.md`, `references/13-responsive.md`.

### Phase 6 — Self-score & audit loop

Hand the build to the `awwwards-audit` skill: score it against the rubric,
then verify every number in the fixture browser. Iterate until predicted
score ≥ 7.0 and no red anti-pattern remains. Do not re-implement the audit
here — the rubric, the audit procedure and the score killers live in
`awwwards-audit`.

### Phase 7 — Submission

Only if the user wants to submit. Read `references/16-submission.md`.

## Non-negotiables

These are hard rules. Violating any one of them caps the site below 7.

- **60fps sustained** on a mid-range device. Not on your machine — on a throttled one.
- **LCP < 1.5s, CLS < 0.05, INP < 100ms**, total page weight < 3MB for the first view.
- **`prefers-reduced-motion` is honoured everywhere**, with equivalent non-animated cues.
- **Keyboard operable**: visible focus, logical order, skip link, no keyboard traps.
- **Mobile is designed, not shrunk.** Hover-only interactions have touch equivalents.
- **Real content.** No lorem ipsum, no stock photography, no placeholder names, ever.
- **Design system consistency** between home and inner pages — jurors always click through.
- **No template smell.** Default theme spacing, stock hero layouts and generic component
  libraries are recognized instantly by a jury of working designers.

## Reference map

| File | Read when |
| --- | --- |
| `awwwards-audit` (skill) | Phase 6. Rubric, self-scoring sheet, audit procedure, anti-patterns |
| `references/02-concept.md` | Phase 0. Concept, narrative, art direction registers |
| `references/03-typography.md` | Phase 1. Type systems, fluid scale, variable fonts, kinetic type |
| `references/04-color-and-layout.md` | Phase 1. Color roles, contrast, grid, composition, spacing |
| `references/05-motion.md` | Phase 1–2. Easing, timing, choreography, signature moment |
| `references/06-stack.md` | Phase 3. Stack matrix, versions, project setup |
| `references/07-scroll.md` | Phase 3. Lenis + ScrollTrigger, native scroll-driven CSS, pinning, horizontal |
| `references/08-webgl.md` | Phase 3, only if 3D. Three.js patterns, shaders, DOM sync, perf |
| `references/09-transitions.md` | Phase 4. Preloaders, page transitions, View Transitions API |
| `references/10-interactions.md` | Phase 4. Cursor, magnetic, hover, sound, micro-detail |
| `references/11-performance.md` | Phase 5. Budgets, CWV, asset pipeline, profiling |
| `references/12-accessibility.md` | Phase 5. A11y for motion-heavy sites, Developer Award |
| `references/13-responsive.md` | Phase 5. Mobile Excellence, touch, fluid systems |
| `references/16-submission.md` | Phase 7. Submission playbook and timing |
| `references/17-video.md` | Phase 3, video-led concepts. Encoding, HLS, previews, custom player |
| `references/18-deepdive.md` | Phase 0, or on request. Dissect an awarded site into a reusable idea card |
| `references/19-scroll-scrub.md` | Phase 2–3. Scroll-scrubbed camera flight, when the film is the concept |
| `assets/checklists/pre-flight.md` | Before submission. Printable checklist across all phases |

## Reviewing an existing site

If the user asks "is this Awwwards-worthy?" or "improve my site", that is
`awwwards-audit`'s job, not this skill's: it scores the site, reports the
three highest-leverage fixes and the predicted score after fixing them, and
says bluntly whether the *concept* is the ceiling. If the user then wants
the fixes built, come back here with the audit's fix list and work it
phase by phase.

## Check it worked

- Phases 0–2 are written down (concept sentence, tokens, signature-moment
  spec) before any markup exists.
- The build runs in the fixture at 60fps sustained, LCP < 1.5s, CLS < 0.05,
  INP < 100ms, first view under 3 MB — measured, not guessed.
- `awwwards-audit` reports predicted score ≥ 7.0 with no red anti-pattern
  remaining.
- The site is complete with motion off, on keyboard only, and at 320px.

## Limits

- This skill builds; it does not score. Scoring and the measured audit live
  in `awwwards-audit`.
- It builds in the fixture. A live production deploy or a public URL is out
  of scope for verification — the build can be deployed after Phase 6
  passes, but the audit never runs against the live site.
- It cannot measure what the verification surface cannot expose. Report
  those metrics as unmeasured and say which ones they are.
- A site with no concept cannot be built into an award winner. If Phase 0
  has no one-sentence concept, stop and fix the concept, not the code.
