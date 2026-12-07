---
name: instagram-agent
description: "Run one Instagram account from the writing side: Reels off 26 scored hook formulas, viral research ranked by outlier multiple, captions linted at the 125-character cut, carousels, stories, profile scoring, weekly planning, comments, replies, DMs, repurposing and post-mortems — all through the person's own voice. Use when the user wants a Reel script, a hook, a caption, a carousel, a story sequence, a profile fix, a content plan, a comment or reply draft, a DM, or to know what's working in their niche. The skills write; the person posts."
---

# Instagram Agent

Thirteen lanes that run one Instagram account from the writing side. One of
them writes Reels off 26 hook formulas and scores the hook before the person
wastes a take. One finds the reels actually working in the niche and ranks them
by how far each beat its own account. One writes the caption and shows exactly
what the feed shows before the "... more". One scores the profile out of 100
and rewrites what lost points. One plans the week. And one is the humanizer,
which is the reason the rest are usable: it strips the em dashes, the slop
vocabulary and the invisible characters out of a draft, then scores what is
left before the person ever sees it.

Adapted from Jakeschincariol/instagram-agent-skill (MIT). The wording here is
SanRemes's own, the tools are rewritten for this skill, and the posting half
runs through SanRemes's own Instagram connection instead of the upstream
"you post it" ending.

## The rule that is not negotiable

**These skills write. The person posts.** Nothing here logs into Instagram,
publishes, follows, likes, comments or DMs on the person's behalf. Every lane
ends in a copy-ready block, and the person pastes it — or, when they ask for a
post or a schedule, it goes through `instagram-cli` (`post-feed`,
`post-story`, `--publish-at`) with the approval the connector requires. The
one exception is keyword auto-replies in DMs, which Instagram supports through
its own tools and approved partners, and which only fire after somebody
comments first. Automated posting, commenting, following or DMing through
browser automation or a third-party tool violates Instagram's Terms of Use and
gets accounts action-blocked. Do not build it, do not offer it, do not work
around it.

Reading is the same: this pack reads, it does not scrape. Ten accounts, a dozen
reels each, at human speed, with the person driving their own browser. Never
ask for their password, never log in as them, never build a crawler, never loop
collection in the background.

## First: the voice file

Every lane reads the person's voice file, `~/workspace/instagram/voice.md`
(template in `assets/templates/voice.md`). It holds how they talk on camera,
what they never say, who they are talking to, the positions they hold, what is
off limits, and the real numbers and stories they are happy to put their name
on. If it does not exist, write the script first in a sensible default voice,
meeting the constraints the person gave, then offer to adapt it to their voice.
Offer to build the voice file from three of their own reels if they want one,
but never block a script on it: a draft in a default voice is usable, a refusal
to write is not. Ten minutes on the voice file is the difference between scripts
they shoot and scripts they rewrite.

The other shared files live beside it: `swipe.md` (what `/ig-viral` found),
`log.md` (what was posted, with the hook formula used), `plan.md` (the current
week from `/ig-plan`). Lanes read them when they exist.

## The thirteen lanes

| lane | does | reference |
| --- | --- | --- |
| `ig-reel` | One idea into a Reel. Three hooks from 26 formulas, scored, then the script, the on-screen text and a timed beat sheet. | `references/ig-reel.md` |
| `ig-viral` | Finds what is working in the niche, ranks it by multiple over each account's own median, names the formula, writes the swipe file. | `references/ig-viral.md` |
| `ig-caption` | Writes and lints the caption. Shows the 125 characters the feed displays before the tap. | `references/ig-caption.md` |
| `ig-carousel` | Swipe posts: a cover that earns the swipe, copy for every slide, and the 1080x1350 files. | `references/ig-carousel.md` |
| `ig-story` | The daily story sequence, which sticker does what, and a DM funnel where they reach out first. | `references/ig-story.md` |
| `ig-profile` | Grades the profile on a 12-part rubric out of 100, then rewrites the biggest problems first. | `references/ig-profile.md` |
| `ig-plan` | The week: what to post, which format, when, and 10 accounts to engage with. | `references/ig-plan.md` |
| `ig-human` | The humanizer. Two scripts that actually run. | `references/ig-human.md` |
| `ig-comment` | Comments on other people's posts. Nine types, picked by what the post actually is. Never "🔥🔥🔥". | `references/ig-comment.md` |
| `ig-reply` | Comments on the person's own posts. Sorts into keyword / lead / substance / question / support / noise, then replies in that order. | `references/ig-reply.md` |
| `ig-dm` | Keyword deliveries, first messages, collab pitches, and the two follow-ups. Only two. | `references/ig-dm.md` |
| `ig-repurpose` | Turns one video, podcast or newsletter into a week of standalone reels and carousels. | `references/ig-repurpose.md` |
| `ig-audit` | Reviews what was already posted. Ranks by outlier multiple and sends per reach, not views. | `references/ig-audit.md` |

Route the request to its lane and read that lane's reference before writing.
Two lanes run in sequence more often than one alone: `ig-viral` first for
evidence, then `ig-reel` or `ig-plan` to use it; `ig-reel` then `ig-caption`;
every lane then `ig-human` before the copy-ready block.

## The tools that actually run

Six small Python scripts in `assets/scripts/`, no dependencies, no network,
nothing uploaded. They run on the person's machine, on their text. Run them
through `execute_code` with `python3`:

| script | job |
| --- | --- |
| `hookscore.py` | Scores a hook on five properties (LENGTH, SPECIFICITY, STAKES, FRONTLOAD, ADDRESS). Ranks options; the weakest property caps the score. |
| `beats.py` | Turns a script into a timed beat sheet at the person's speaking rate (default 165 wpm, `--wpm` when the voice file gives a rate). Flags a hook past 3s, a beat over 4s, a run of beats with nothing concrete, and no loop back to the first line. |
| `caption.py` | Prints the 125-character feed window as the feed shows it, then lints length, first line, concreteness, hashtags, tag placement, links, the single ask, and search terms. |
| `humanize.py` | Three cleaning passes: invisible characters, typography, the slop lexicon in `assets/slop.json`. `--report` shows every change. |
| `detect.py` | Scores a draft on five checks (BURSTINESS, SPECIFICITY, SLOP DENSITY, FINGERPRINT, VOICE). PASS needs 70+ overall with no check below 55. |
| `swipe.py` | Ranks captured reels by outlier multiple over each account's own median and names the hook formula. |

## What the numbers mean, honestly

The hook scorer was tested by its author on 74 real short-form hooks: it
catches bad hooks well (AUC 0.83 against deliberately bad ones) and does not
pick winners (AUC 0.56 separating one creator's hits from their misses, where
0.50 is a coin flip). Only SPECIFICITY separated the bands meaningfully. So
the honest use is: kill the obviously weak hooks before shooting, then trust
the person's own retention graph. Nothing that reads text can tell which of
two decent hooks will travel, because that is decided by their face, their
edit, their audio and who Instagram shows it to. Say this when the score is
shown, not as a footnote.

The five detection checks are local heuristics modelled on the signals public
detectors key on. They are not GPTZero, Originality, Copyleaks, Winston or
Turnitin, they do not call those services, and they cannot promise those
verdicts. Never tell a person their text is undetectable.

## Rules every lane follows

- **Never fabricate.** No invented metrics, clients, revenue or outcomes under
  the person's name, even as a placeholder. If a draft needs a number that was
  not given, leave `{{your number}}` in it and flag it.
- **Platform numbers go stale.** Instagram capped hashtags at five per post on
  18 December 2025, down from thirty. The linter enforces five. If something
  here contradicts what Instagram is doing when it is read, Instagram is right.
- **Copy the formula, never the video.** The hook shape, the structure, the
  length, the pattern of cuts. Not their script, not their voice, not their
  edit. Attribute every row in a swipe file to the account it came from.
- **One ask at the end.** Comment a keyword, save it, or follow. One.
- **Tamil reels.** The hook formulas are shapes, not English sentences: they
  work for Tamil scripts too. The scoring scripts are tuned for English —
  `hookscore.py` and `detect.py` on Tamil text will misread it, so for a Tamil
  reel use the formulas for structure, time the beats with `--wpm` at the
  person's own Tamil speaking rate, and skip the slop scoring on Tamil text.
  The `humanizer` lane runs on English text only.
