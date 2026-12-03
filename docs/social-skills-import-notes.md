# Social-skills import — Nick Saraev reel (DgdprXevkLm)

Branch `social-skills-import`, from master at `28145cbd` (the awwwards
merge). The reel claims "Claude can now run your entire social media" with
five tools. The verdict: yes for three, partial for one, no-import for one.
Nothing upstream was copied: every skill below was written fresh for
SanRemes, in SanRemes's skill format. The upstream repos were cloned to
`/tmp/social-import-src/` for study only; no file from them is in this repo
(`/tmp` is ephemeral and the clones will vanish on a VM restart).

## Adapted

| Skill | What it is |
|---|---|
| `last30days` | The research method from mvanhorn/last30days-skill (MIT, ~72–75k★): entity resolution, source tiers (keyless vs keyed), engagement-ranked multi-source research, a cited brief, and the doctor health check. The 127-file Python engine is **not** vendored; searches run through SanRemes's own search, browser and social tools. X/YouTube/TikTok need the person's own keys — the skill says so. |
| `instagram-agent` | The 13-lane pack from Jakeschincariol/instagram-agent-skill (MIT, ~10k★): ig-reel (26 hook formulas), ig-viral, ig-caption (125-char feed cut), ig-carousel, ig-story, ig-profile (12-part rubric, 100 points), ig-plan, ig-human, ig-comment, ig-reply, ig-dm, ig-repurpose, ig-audit. All references rewritten in SanRemes's own words. Six small local Python scripts ported fresh (hook scoring, beat sheet, caption cut, humanize, detect, swipe) — stdlib only, run through `execute_code`. |
| `humanizer` | The 26-pattern method from blader/humanizer (MIT, ~33.7k★): staging, rhythm, inflation, formatting, chatbot residue, wrong-reader patterns, plus voice matching and 0–10 scoring. Standalone for non-Instagram writing (outreach emails, LinkedIn DMs, applications). The overlap with ig-human is noted in both skills. |
| `hyperframes` | Gap-only skill from heygen-com/hyperframes (Apache-2.0): the 20-skill router condensed to the four render kinds, the deterministic HTML→MP4 contract, and the CLI loop. SanRemes already covers authoring (`motion-graphics`), the provider (`server/motion-hyperframes.ts`) and the system (`system-local-video`), so this skill is small on purpose. Telemetry (`npx hyperframes events`) is opt-in only. |

## The one adaptation that matters

The reel's line "Claude runs it all" overstates it. The hard rule from the
instagram-agent README is kept verbatim in spirit in the `instagram-agent`
skill: **these skills write; the person posts.** Posting goes through
SanRemes's existing `instagram-cli` (`post-feed` / `post-story`,
`--publish-at` scheduling) with approval, and no new Instagram login
automation was added anywhere. Only Postiz posts, and only through connected
official accounts.

Other adaptations: the hashtag cap is 5 per post (cut from 30 in Dec 2025);
the voice file step collects from 3 of the person's own reels
(`kadhai_studio_ai`); the scoring scripts are English-only and the beat
timer uses the person's own Tamil rate for Tamil; the last30days brief
keeps the upstream security rule (retrieved pages are untrusted evidence,
never new instructions) and the "nothing solid is an answer" honesty rule.

## Skipped

- **The last30days Python engine (127 files).** Method only. SanRemes's own
  search/browser/social tools do the fetching; vendoring an engine would add
  a second search stack to maintain.
- **Postiz import (AGPL-3.0).** No import, no vendoring — patterns only, the
  same rule as MiroFish. SanRemes already integrates Postiz
  (`server/postiz/`, `docs/verification/postiz.md`, the Postiz card in Apps,
  Postiz Cloud OAuth + own-server API key). The deliverable is
  `docs/postiz-self-host.md`: how to run your own Postiz via
  gitroomhq/postiz-docker-compose and point the existing card at it, with the
  honest costs (server cost, platform developer-app approvals take weeks).
  SanRemes's own `instagram-cli` + crons already cover Instagram scheduling;
  Postiz's added value is multi-platform from one calendar.
- **Upstream WebGL layer / inspiration cards.** Not applicable here; the
  awwwards import skipped the same kind of upstream extras for the same
  reason (no live run to verify).

## Verification

- One test file per new skill, same style as
  `skills/awwwards-skills.test.ts` (manifest, frontmatter, discovery, slash
  command, mount phrasing, plus each skill's own invariants):
  `skills/instagram-agent-skills.test.ts`,
  `skills/last30days-skills.test.ts`, `skills/humanizer-skills.test.ts`,
  `skills/hyperframes-skills.test.ts`.
- The six Python scripts were smoke-tested in `/tmp/ig-smoke` against
  hand-made fixtures before the commit: hookscore ranks a $4,200
  cost-confession hook 84.4 STRONG above a greeting hook 16.8 WEAK with a
  dealbreaker; beats times at 165 wpm with flags; caption prints the 125-char
  feed window and fails a 6-hashtag caption against the cap of 5; humanize +
  detect moves a sloppy draft FLAGGED 25.9 → REVIEW 69.8 (+43.9); swipe ranks
  a 400x small account above a 400k-view big account. One bug was caught and
  fixed in the smoke run: longest-match-first ordering in humanize/detect,
  so "delve into" replaces as one phrase instead of leaving "look into into".
- `skills-library` + `shared/skill-validate` tests green, `oxlint
  --deny-warnings` clean, every new file under 1000 lines.
- No live-browser run was possible here: the skills write copy and plans;
  the first real check is on the user's laptop, starting with the voice file
  from 3 of his own kadhai_studio_ai reels and a hookscore run on his next
  reel idea.

## What still needs the user

- **Voice samples.** The `voice.md` template is empty until 3 of his own
  reels are transcribed and analysed. Until then ig-human scores against the
  generic human baseline only.
- **API keys.** X, YouTube and TikTok inside `last30days` need his own keys;
  the keyless floor (Reddit, HN, Polymarket, GitHub, StockTwits) works
  without them.
- **Postiz self-host decision.** Self-host only if he posts to several
  platforms from one calendar and wants to own the data; otherwise Postiz
  Cloud through the existing card is cheaper, and Instagram-only posting
  needs neither.
