---
name: letterpress
description: "Drop in PDFs, Word files, and text, and get a finished deck, one-pager, graphic, or audio brief in the person's own brand — with every number traced to its source. Use when the person hands over documents and wants a presentable output from them."
---

# Letterpress

Documents in, a finished piece out — in the person's brand, with every
number traceable to the document it came from. A number that cannot be
traced is dropped, and the drop is noted.

Source: adapted from the Letterpress plugin pattern
(https://github.com/Dgardenhire/hermes-letterpress, MIT license via its
install-from-Git URL). The pattern is the idea only — documents to
branded output, numbers traced to sources. The wording is SanRemes's
own.

## Inputs

- PDF files, Word files, and plain text. Read PDFs and Word files with
  the tools that already read them in this tree — the `pdf` skill for
  PDF text, the `word` skill for Word documents — not with a new
  reader.
- The person names the output: a deck, a one-pager, a graphic, or an
  audio brief. If they name none, ask; do not guess the format.
- Brand comes from the person: colours, fonts, logo, and tone, stated
  in their own words or read from a brand file they point at. Never
  invent brand assets. With no brand given, the output is plain and
  unbranded, and says so.

## The tracing rule

This rule is mandatory, not a preference.

- Every number in the output names its source document and its
  location in that document — page, section, or table — beside the
  number or in a source note attached to it.
- A number with no source is dropped from the output, and the output
  carries a note naming what was dropped and why: "Dropped: [figure]
  — no source found in the supplied documents."
- A number that appears in two sources with different values is not
  picked silently. Both values are shown with their sources, and the
  person is asked which stands.
- Computed numbers name their inputs: a total names the figures it
  adds, a percentage names the numerator and denominator, each with
  its source. A calculation whose inputs cannot be traced is dropped
  the same way.
- Quotations are traced the same way: who said it, in which document,
  where. An unattributed quotation is dropped with a note.

Before delivering, re-read the output once against the source list.
Any number left without a source note is a defect, not a detail.

## Outputs

- **Deck.** One idea per slide, a title that states the point, and
  the numbers that support it with their sources. Built through the
  artifact builder already in this tree (`build_artifact`), or as
  Markdown slides when the person asks for text only.
- **One-pager.** The whole story on one page: the point, the three
  strongest supporting numbers with sources, and what happens next.
  Anything that does not fit is cut, not shrunk.
- **Graphic.** One chart or figure per graphic, one message, sources
  in the caption. A graphic that needs a paragraph of explanation is
  two graphics or a one-pager instead.
- **Audio brief.** A spoken script of the one-pager, written to be
  heard: short sentences, numbers rounded to what an ear can hold,
  sources named in words ("from the Q3 report, page 4"). The audio is
  read through the voice path that already exists in this tree —
  `server/tts` and `POST /api/tts/speak`, with the person's configured
  voice. No new audio pipeline is built here; if no voice is
  configured, deliver the script with a note that audio needs a voice
  set up first.

## What stays out

- No numbers from memory, from the web, or from an earlier draft
  unless the person supplies that document too. The supplied
  documents are the only sources.
- No invented case studies, testimonials, or market figures. If the
  output needs one, ask the person for the document it comes from.
- No brand claims the documents do not support. The output presents
  what the sources say; it does not upgrade them.
