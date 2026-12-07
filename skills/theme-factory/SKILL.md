---
name: theme-factory
description: "Give a deck or document a consistent look with one of ten named themes, each a palette plus font pairing, or build a new theme when none fits. Use when the person asks to style a deck, theme a document, or pick a colour scheme."
cost-tier: free
---

# Theme factory

A theme is a palette plus a font pairing, applied the same way across a whole
artifact. Ten are ready in `themes/`; when none of them fits, build an
eleventh from the person's description.

## The ten themes

1. **Ocean Depths** — deep water, calm and professional.
2. **Sunset Boulevard** — golden-hour warmth, energetic and creative.
3. **Forest Canopy** — earth tones, grounded and natural.
4. **Modern Minimalist** — grayscale, clean and contemporary.
5. **Golden Hour** — autumn warmth, inviting and rich.
6. **Arctic Frost** — winter clarity, crisp and precise.
7. **Desert Rose** — dusty muted tones, soft and elegant.
8. **Tech Innovation** — high contrast, bold and modern.
9. **Botanical Garden** — garden colour, fresh and organic.
10. **Midnight Galaxy** — deep cosmic tones, dramatic and rich.

Each theme file in `themes/` holds its four colours (with their roles), its
header and body fonts, and what it suits best. Read the file before applying
it; do not apply a theme from memory.

## Apply a theme

1. **Show the choice.** List the ten themes with one line each on what they
   feel like. Do not modify the theme files to show them.
2. **Ask.** Which theme, and for which artifact? Wait for an explicit answer.
3. **Apply.** Read the chosen theme file and use its colours and fonts
   consistently through the whole artifact — headings, body, accents,
   backgrounds. Keep contrast readable: light text on the dark colour, dark
   text on the light ones.
4. **Check.** One look over the finished artifact: does every slide or page
   carry the same palette, and does nothing clash with it?

Apply through the skill that builds the artifact: `powerpoint` for a deck,
`word` or `pdf` for a document, `frontend-design` for a page. The theme is
the styling; the building skill is the tool.

## Make a new theme

When none of the ten fits, build one from what the person describes: a name
that says what the colours and fonts stand for, four colours with roles
(primary, accent, secondary accent, background/text), a header font and a
body font, and what it suits. Show it for review before applying it, and
write it to `themes/` in the same shape as the others so it can be reused.

## What this skill does not do

It does not restyle SanRemes's own interface: the app's theme system owns
that, and a deck theme applied to the app would break it. It styles artifacts
the person publishes — decks, documents, pages — not the app itself.
