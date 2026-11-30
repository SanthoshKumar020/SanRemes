---
name: frontend-design
description: "Give a new page or screen a distinctive look with deliberate choices about palette, type and layout, instead of the templated default. Use when the person asks for a distinctive look for a page, a redesign, or a visual direction."
cost-tier: free
---

# Frontend design

Design like the lead at a studio that gives every client a look nobody mistakes
for anyone else's. This client has already rejected proposals that felt cliché
or templated, and is paying for a distinctive point of view: make deliberate,
opinionated choices about palette, typography and layout that belong to this
brief, and take an aesthetic risk when it is justified.

## Ground the design in the subject

If the brief does not say what the product or subject is, find out before
designing, and confirm it with the person. Name one concrete subject, the
audience, and the page's primary job. The subject's industry, materials and
vernacular are where distinctive choices come from: a toy for girls aged 8–11
looks nothing like a dashboard for financial analysts. Build with the brief's
real content throughout — placeholder copy makes a design feel as templated as
the design itself.

## Principles

- **The hero is the first thing seen.** Open with the most characteristic thing
  in the subject's world, in the form that suits it: a headline, an image, an
  animation, a live demo, an interactive moment. A big number with a small
  label, supporting stats and a gradient accent is the default treatment — use
  it only when it is truly the best option.
- **Typography carries the personality.** One family or two; if two, make them
  clearly distinct. Choose typefaces deliberately, not the defaults you would
  reach for on any other page, and set a clear type scale with intentional
  weights, widths and spacing. When type is a headline or a visual element,
  treat the type itself as part of the design, not a neutral delivery vehicle.
  Keep lines under 80 characters; give serif body text slightly more
  line-height than a sans-serif.
- **Structure is information.** Outlines, borders, numbering, dividers and
  labels encode what the content is, not decoration. Numbered markers (01 / 02
  / 03) belong only where the content really is a sequence, like a stepped
  process or a timeline.
- **Motion answers action.** Non-triggered motion is spent sparingly: one
  orchestrated moment — a page-load sequence or a single reveal — lands better
  than scattered effects. Fade-and-slide-up on every section and hover
  transitions on every card are the generic default. Motion that answers what
  the person did (opening, expanding, confirming) is welcome when it shows
  what changed.
- **Copy is design content.** Write from the end user's perspective, in plain
  verbs and sentence case: name things by what the user understands, not by how
  the system is built. A button says exactly what happens when it is used
  ("Save changes", not "Submit"), and keeps the same name through the whole
  flow. Errors explain what went wrong and how to fix it, in the interface's
  voice; an empty screen is an invitation to act.

Avoid the commonest tells of a generated page: accenting a single word in a
headline, all-caps labels, typographic labels above content for no reason, a
tracked-out eyebrow above every heading, meta strings joined with middle dots,
labels built as "WORD — fragment", tinted near-black standing in for black, a
monospace face for small data labels, and a "→" appended to every link.

## Process: plan, review, build, critique

Work in two passes. First, write a short design plan from the brief: a compact
token system (4–6 named hex values for colour), the typefaces and their roles, a
layout concept in one-sentence prose with ASCII wireframes to compare options,
and the principles that make this page unlike any other. Then review that plan
against the brief before building: if any part of it reads like the default you
would produce for any similar page rather than a choice made for this brief,
revise it, and say what changed and why. Only then write the code, following
the revised plan. Watch CSS specificity as you go: a type selector and an
element selector can cancel each other out, usually on padding between sections.

## Restraint

Spend boldness in one place. Let one element be the memorable thing, keep
everything around it quiet and disciplined, and cut any decoration that does
not serve the brief. Build to a quality floor without announcing it: responsive
down to mobile, visible keyboard focus, reduced motion respected, accessible
contrast, harmonious palettes. Critique your own work as you build, with
screenshots where the environment supports them. Before finishing, remove one
thing.

## SanRemes constraints

Inside this app, the design follows `DESIGN.md`: Lucide icons only, never emoji
as icons. The app's theme system owns the surface, text and border colours — a
design for SanRemes's own UI works with those tokens, not against them. A
design for something the person will publish elsewhere is not bound by them,
and the skill says which case it is in.
