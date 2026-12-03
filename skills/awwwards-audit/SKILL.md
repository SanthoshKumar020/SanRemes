---
name: awwwards-audit
description: "Score a site against the Awwwards jury rubric (Design 40 / Usability 30 / Creativity 20 / Content 10) and audit it in a real browser: measured Core Web Vitals, breakpoint sweep, keyboard and reduced-motion passes, and the score killers. Use when the user asks whether a site is Awwwards-worthy, wants a design audit, or wants the three highest-leverage fixes."
---

# Design audit (Awwwards rubric)

Score a site the way an Awwwards jury would, and prove every number in a
real browser. Awwwards is not a style — it is a scoring system, and this
skill is the audit half of it: rubric, measurement, score killers. It does
not build sites and it does not write concepts. It only judges what already
exists.

Adapted from SandroHub013/awwwards-skill (MIT). "Awwwards" is a trademark
of Awwwards S.L.; this is an independent, unofficial reference, not
affiliated with or endorsed by Awwwards.

## When to use this skill

- The user asks "is this site Awwwards-worthy?", "score my site", or "audit this site".
- The user wants the three highest-leverage design fixes for a site.
- A site the agent just built needs a design-quality gate before it is shown.
- The user asks for a design audit of a specific page or flow.

## The one rule that matters

Never report a performance or accessibility number you did not measure. A
metric the verification surface cannot read is reported as unmeasured, never
guessed, and unmeasured is not a pass. The audit runs against an isolated
fixture build, never the person's live app or data, and never a public site.

## 1. Start from a fixture, never the live site

SanRemes verifies against an isolated fixture, never the person's running app
or data. Launch one first:

```sh
node --experimental-strip-types scripts/control-sanremes.ts launch
```

It prints a URL, a PID, a data directory and a log path, and stays attached
to that exact child. Serve the site under audit from that fixture and drive
it with the same command surface the app itself publishes:

```sh
pnpm control:sanremes doctor --url http://127.0.0.1:PORT
```

Mutating commands refuse silent port discovery, so a check can never wander
onto the person's live app by accident. The full verification procedure
lives in `docs/verification/README.md`; follow it rather than inventing a
shortcut. Drive the fixture in SanRemes's browser (the browser steps in the
Computer feature): load the page, wait for it to settle (network idle), look
at what actually rendered, and only then act. Do not inspect the DOM before
the page has settled — an early read sees a loading shell and every selector
taken from it is wrong.

If the user asks to audit a live public URL, stop and say so: this skill
audits the fixture build. Offer to audit the local build instead.

## 2. The rubric

Four criteria, fixed weights, scored 0–10:

| Criterion | Weight | What it measures |
| --- | --- | --- |
| Design | 40% | Visual hierarchy, type system, colour intent, spacing, states, consistency across every page |
| Usability | 30% | Navigation, speed, responsiveness, accessibility, Core Web Vitals |
| Creativity | 20% | One idea, one signature moment, original interaction |
| Content | 10% | Real copy, real imagery, art direction and content authored together |

Mechanics: at least 18 jurors score each site and the 3 scores furthest from
the average are dropped — outlier love and outlier hate both disappear. You
win by giving no juror a reason to mark you down, not by delighting one.
Honorable Mention needs jury ≥ 6.5 and user vote ≥ 6.5, independently. Site
of the Day is the highest-scored site of the day. Every SOTD winner is
re-scored by a developer jury; above 7 earns the Developer Award (code
quality, cross-browser and cross-device behaviour, responsive optimisation,
accessibility, performance, SEO). Mobile Excellence is judged on
mobile-specific optimisation. Pre-made templates are rejected; a failed
submission is public record.

What each criterion rewards and punishes:

- Design rewards deliberate hierarchy, a real type system (scale, weights,
  measure, rhythm), colour used with intent and restraint, generous
  consistent spacing, designed hover/focus/active states, and the same
  design language on inner pages, forms and footers. It punishes stock
  photography, default component-library look, inconsistent tokens (three
  greys, four radii, five shadows), homepage polish with an unstyled inner
  page, and text on images with no contrast control.
- Usability rewards obvious navigation, fast first paint, smooth 60fps
  interaction, responsive design that was designed per breakpoint,
  accessible contrast, focus, keyboard and reduced-motion, and readable body
  copy. It punishes 5s+ loads, scroll-jacking, hidden navigation, tiny tap
  targets, hover-only affordances on touch, layout shift, and anything that
  needs a tutorial. This is the criterion that quietly eliminates the most
  beautiful sites: it is 30% and objectively measurable.
- Creativity rewards an idea — interaction that expresses the subject, one
  signature moment, craft in an unexpected place, 3D/WebGL/audio when it
  serves the concept. It punishes novelty without meaning, effects copied
  from last month's SOTD, and "creative" that is really just hard to use.
- Content rewards real copy with a voice, original photography or motion,
  and microcopy considered everywhere (labels, empty states, errors, alt
  text). It punishes lorem ipsum, stock, placeholder names and fake case
  studies. Only 10% of the score, but fake content drags all four numbers
  down at once.

## 3. The audit pass

Run every step against the fixture build, in the browser. Record the
condition each measurement was taken under (viewport, throttle, CPU); a
number without its condition is not evidence.

### 0. Baseline capture

Load the fixture URL. The console must be empty of errors and warnings on
load. Check the network for 404s, oversized assets, third parties and
blocking requests. Screenshot the page at desktop width. Record: request
count, total transfer, the largest five assets, any request over 500 KB, any
third-party domain.

### 1. Cold-load performance

Reload the fixture under the slowest condition the verification surface
supports (throttled network and CPU when available) and read the trace:
LCP, CLS, INP, first-view transfer. Pass criteria: LCP < 1.5s, CLS < 0.05,
INP < 100ms, first view under 3 MB. Read these from the page's own
performance data in the browser; if the surface cannot expose a metric,
report it as unmeasured. Lighthouse is optional — run it only if the
environment provides it, and never report a Lighthouse score you did not
run. Targets when it runs: Performance ≥ 90 (mobile, throttled),
Accessibility 100, Best Practices ≥ 95, SEO ≥ 95.

### 2. Sustained frame rate on the signature scene

Drive through the heaviest scene or the signature interaction and hold it
for 60 seconds, then re-check: thermal and GC throttling after a minute is
common and reads as broken to a juror. The pass is 60fps sustained. Read
the trace for long tasks, forced reflow and dropped frames. For a WebGL
scene, sample the renderer's own counters where exposed: draw calls under
100, and the memory counters must stabilise, not climb, across route
changes.

### 3. Mobile pass

Sweep the breakpoints with the browser's device emulation, not a resized
window — a real window will not go below roughly 500px, so a narrow check
done by resize is meaningless. Use 320, 390, 768, 1440 and 1920 widths,
plus a landscape phone (short viewports are where pinned 100vh scenes
break). At every width the page must have no horizontal overflow: compare
the document's scroll width against its client width and require them to
match. Screenshot each width. Check tap targets: every link, button and
input must be at least 44px tall; a narrow text link is acceptable only
when neighbouring targets are at least 24px apart.

### 4. Reduced motion

Run the fixture with reduced motion forced and confirm the page reports
itself as reduced-motion. The site must be complete and calm — not blank,
not frozen mid-animation, no element stuck at zero opacity. Scroll through
it and screenshot the result.

### 5. Keyboard and accessibility

Tab through the primary journey: the first stop must be the skip link, and
focus must be visibly styled at every stop (check the focused element's
outline and shadow). Confirm: heading order is sane, landmarks exist (one
main, one nav, one h1), every image has alt text, there are no div-buttons,
and images carry dimensions (a CLS risk when missing). Then verify 200%
zoom: at roughly half the desktop width there must be no horizontal
overflow. Run a keyboard-only pass by hand; a screen-reader pass too when
one is available.

### 6. Content and metadata

Read the title, meta description, og:image, page language and canonical
link. Search the rendered text for placeholder strings (lorem ipsum,
placeholder, company name, your text here, coming soon) — a match must be
false. Read a true before acting on it: a page that writes about
placeholder content trips the check legitimately; confirm the match is real
placeholder text, not prose about it. Repeat the content check on every
route, plus the 404 page: load a definitely-not-a-page URL and screenshot
it.

## 4. Anti-patterns — the score killers

Check this list before scoring. Anything marked RED caps the site below 7
on its own.

RED — automatic disqualifiers:

1. Template smell: purchased theme, page-builder defaults, unmodified
   component library, AI-generated layout with default spacing.
2. Placeholder content: lorem ipsum, "Company Name", stock photography,
   identical fake case studies, an empty blog with one "Hello world" post.
3. Broken on mobile: horizontal overflow, clipped hero, unreachable
   navigation, dead hover-only interactions, tiny targets.
4. Slow: 5s+ to meaningful content, or a preloader hiding content that
   already loaded.
5. Sub-30fps on a mid-range device during the signature interaction.
6. Inaccessible core journey: no keyboard access, no focus indicator,
   essential content only inside a canvas.
7. Unfinished edges: unstyled 404, forms that do nothing, dead links, a
   "coming soon" section, console errors on load.
8. Homepage-only design: a stunning hero and an inner page that looks like
   a different project. Jurors always click through.

Design failures: no token system (three greys, four radii, five shadows);
arbitrary section spacing; everything centred, every section the same
height; type at default weights and sizes, body copy at 14px, 100+
character measure; text over imagery with no contrast strategy; icons from
three sets at three stroke weights; a footer built last at 40% of the
header's care; dark mode that is an inverted light mode; decorative
gradients standing in for an idea.

Motion failures: twenty effects, no signature moment; reveal-on-scroll
applied indiscriminately; elements animating in every time they scroll
past; parallax on body text; scroll-jacking (fighting the wheel, breaking
the scrollbar, disabling Space/PageDown); pinned sections longer than
about four viewport heights with no progress signal; easing inconsistency;
durations that ignore distance; animation blocking the content the user
came for; will-change left on permanently; no prefers-reduced-motion path,
or one that makes the site blank.

Technical failures: two animation loops desyncing DOM and canvas; layout
reads inside scroll handlers; one scroll trigger per element; animating
layout properties (width, top, margin, font-size, box-shadow); full-screen
blur animating every frame; Three.js resources never disposed, memory
climbing on route change; no WebGL context-loss handler; uncapped
devicePixelRatio on mobile; a 4000px hero image for a 1440px viewport; PNG
where AVIF belongs; six static font weights instead of one variable file;
client-rendered hero (kills LCP and crawlability); third-party scripts
loaded eagerly and shifting layout; a custom router that forgets popstate,
document.title, focus management or scroll reset; a failed fetch leaving a
permanent skeleton.

Content and meta failures: typos in the hero; inconsistent capitalisation
across nav items; alt text that says "image" or is missing; no og:image,
default favicon, a title that reads "Home | Vite App"; generic marketing
copy that contradicts the art direction; case studies with no dates, no
credits, no outcomes; untranslated strings in a multilingual site.

Fast pre-flight (5 minutes):

- Console clean, network has no 404s
- Cold load on throttled mobile: content visible under 1.5s
- Tab through the whole page: focus always visible, order sane
- Reduced motion forced: site complete and calm
- 320px width: no horizontal scroll
- Every inner page, 404 and form checked for design consistency
- All copy proof-read; no placeholder strings anywhere in the DOM
- Signature moment works on touch
- Sustained 60fps for 60s on the heaviest scene

## 5. Self-scoring sheet

Score each row 0–10, honestly and pessimistically. Multiply and sum.

DESIGN (×0.40)

- Type system: scale, pairing, measure, rhythm, optical sizing
- Colour: roles defined, contrast verified, restraint shown
- Layout: grid discipline, alignment, generous consistent spacing
- Detail: hover/focus/active/loading/empty/error states all designed
- Consistency: inner pages, forms, footer, 404 match the home page
- Craft: nothing looks accidental at any viewport

USABILITY (×0.30)

- Navigation obvious in under 3s, orientation always clear
- LCP < 1.5s / CLS < 0.05 / INP < 100ms (measured, not guessed)
- 60fps sustained under CPU throttle 4x
- Mobile designed, touch targets ≥ 44px, no hover-only affordance
- Keyboard: focus visible, order logical, skip link, no traps
- prefers-reduced-motion honoured with equivalent cues
- Body copy readable: size, measure, contrast ≥ 4.5:1

CREATIVITY (×0.20)

- One-sentence concept exists and the site expresses it
- One signature moment, memorable and describable
- Interaction is original, not this season's trend copied
- Risk taken serves the user, not the reel

CONTENT (×0.10)

- Real copy with a voice, proof-read
- Original imagery/motion, art-directed
- Microcopy considered everywhere, including alt text

Interpretation:

- Under 6.0: not submittable. Concept or craft problem, not a polish problem.
- 6.0–6.4: close to Honorable Mention. Fix the two lowest rows.
- 6.5–6.9: Honorable Mention territory.
- 7.0–7.5: Site of the Day contender. Developer Award possible if the dev rows are clean.
- Over 7.5: strong SOTD contender.

Be harsh. A juror spends 60–120 seconds on the site, on their own machine,
at their own window size, with their own connection. Anything that needs
ideal conditions is a loss condition.

## 6. Report

Produce, in this order:

1. Measured numbers — LCP, CLS, INP, transfer, FPS on the signature scene,
   draw calls if 3D, and Lighthouse scores only if Lighthouse ran. Every
   number carries the condition it was measured under.
2. Per-criterion score, with the evidence for each.
3. The three highest-leverage fixes, each with the expected point movement.
4. Predicted score after fixes, and a verdict: not submittable / HM tier /
   SOTD tier.
5. Screenshots at 320 / 390 / 768 / 1440 / 1920 plus reduced-motion and 404.

Be blunt. If the concept is the ceiling, say so — polish does not rescue a
site with no idea.

## Check it worked

- Every reported number was measured in the fixture browser and carries its
  condition; nothing is guessed and nothing unmeasured is called a pass.
- The breakpoint sweep shows no horizontal overflow at any width, and the
  reduced-motion pass shows a complete, calm site.
- The report names the three highest-leverage fixes with expected point
  movement, and the verdict follows from the score, not from optimism.

## Limits

- This skill audits; it does not build, and it does not fix what it finds.
  Fixes are a separate task.
- It audits the fixture build only. A live production site or a public URL
  is out of scope — say so and offer the fixture audit instead.
- It cannot measure what the verification surface cannot expose. Report
  those metrics as unmeasured and say which ones they are.
- A high score on a site with no concept is still a site with no concept.
  The concept row is the ceiling.
