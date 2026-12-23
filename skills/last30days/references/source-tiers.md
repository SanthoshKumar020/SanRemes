# Source tiers

The honest question before any run is what is available with nothing
configured. A useful subset works out of the box; everything else is opt-in
with the person's own keys.

## Keyless — works out of the box

| Source | What it contributes | Notes |
| --- | --- | --- |
| Reddit (public threads, with comments) | Threads and comments, upvotes and reply counts | After Reddit's site search started returning 403s, a keyless web-search floor finds threads and the Arctic Shift archive fills in scores and comments |
| Hacker News | Top threads, comment counts | Algolia HN search, no key |
| Polymarket | Market odds and movement | Gamma API, no key |
| GitHub | PR velocity, stars, releases, issues, discussions | Public repos, no key |
| StockTwits | Sentiment and message volume | No key |

## Needs the person's own keys or session

| Source | What it contributes | What it needs |
| --- | --- | --- |
| X | Posts, likes, reposts, replies | Official X API bearer, or the person's own connected account. Never read a browser session or a cookie without explicit consent. |
| YouTube | Video transcripts, view and like counts | Transcript access via public pages; a key unlocks the full backfill |
| TikTok | Clips, view counts, captions | The person's own key (10,000 free calls on some aggregators, then pay-as-you-go) |
| Bluesky | Posts and engagement | Handle plus app password |
| Dev.to / V2EX / Juejin | Developer community posts | Only when the topic calls for them |

## Always available

Plain web search for the topic, and the person's own connected social search
for public posts. Use web search for pre-research and supplements; it does not
replace the source passes above.

## Rules

- A source that failed is not a source that was quiet. Report the doctor
  outcome (working, no results, rate-limited, auth-failed, unreachable,
  timeout, skipped-unconfigured) and qualify partial coverage in the brief.
- Never load a key, token or cookie value into the conversation. Checks inspect
  names and flags only.
- Never use one provider's key for another provider.
- If the topic lives mostly on a keyed source and no key is configured, say so
  before starting, run the keyless floor, and name what is missing.
