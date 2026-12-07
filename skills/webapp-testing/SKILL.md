---
name: webapp-testing
description: "Check a local web application in a real browser: load it, look at what actually rendered, act on it, and read the console. Use when the person asks to verify a page, test a local app, or see what the browser shows."
cost-tier: free
---

# Testing a local web app

Check the app in a real browser, not by reading its source and guessing. The
pattern is reconnaissance first, then action: load the page, wait for it to
settle, look at what actually rendered, and only then act on it.

## Start from a fixture, never the person's live app

SanRemes verifies against an isolated fixture, never the person's running app or
data. Launch one first:

```sh
node --experimental-strip-types scripts/control-sanremes.ts launch
```

It prints a URL, a PID, a data directory and a log path, and stays attached to
that exact child. Drive it with the same command surface the app itself
publishes:

```sh
pnpm control:sanremes doctor --url http://127.0.0.1:PORT
```

Mutating commands refuse silent port discovery, so a check can never wander onto
the person's live app by accident. The full verification procedure lives in
`docs/verification/README.md`; follow it rather than inventing a shortcut.

## Decision tree

```
Task → Is the page static HTML?
    ├─ Yes → Read the HTML file directly and take the selectors from it.
    │         ├─ Found → Act on the rendered page with those selectors.
    │         └─ Not enough → Treat it as dynamic (below).
    │
    └─ No (dynamic app) → Is the server already running?
        ├─ No → Start it through the fixture launcher above.
        └─ Yes → Reconnaissance, then action:
            1. Load the page and wait for it to settle (network idle).
            2. Screenshot it or read the rendered DOM.
            3. Take the selectors from the rendered state.
            4. Act with the selectors you found.
```

## The one rule that matters

Do not inspect the DOM before the page has settled. On a dynamic app, an early
read sees a loading shell and every selector you take from it is wrong. Wait for
network idle first, then inspect, then act.

## What to capture

- **A screenshot** of the page as rendered, full page when the question is about
  layout. A picture is worth a thousand tokens when the claim is "it looks
  wrong".
- **The rendered DOM** when the question is about what is present: read
  `page.content()` or list the buttons, inputs and links the page actually has.
- **The console log** when the question is about behaviour: errors and warnings
  the page produced while it loaded.
- **The state after the action**: act, wait for the page to settle again, then
  screenshot or read the DOM a second time. An action with no second look proves
  nothing.

## Selectors

Use what the rendered page offers, in this order: `role=`, `text=`, an id, then a
CSS selector. Descriptive selectors survive a restyle; positional ones (`the
third div`) do not. Add a wait for the selector itself (`wait_for_selector`) or
a short timeout when the element appears after an interaction.

## What this skill does not do

It does not test the person's live app, and it does not test a site on the
public internet — the fixture is local by design. It writes no Playwright or
automation scripts of its own: the packaged app cannot rely on a system Python
with Playwright installed, so the work runs through SanRemes's own verification
surface (the fixture launcher, `control:sanremes doctor`, and the browser steps
in the Computer feature). If a check needs a script the app does not have, say
so instead of improvising one.
