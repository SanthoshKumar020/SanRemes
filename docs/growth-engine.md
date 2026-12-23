# SanRemes Growth Engine

A draft-first system for planning, generating, reviewing, and measuring
SanRemes content and outreach. It is **not** an autonomous poster, sender,
or spender: a human approves every post, message, and payment before it
happens (see [Human gates](#human-gates-post--send--pay)).

> Status: design/operations doc for the `growth-engine` branch (SanRemes
> 1.2.0 line). Nothing here is live until the deploy steps below are done
> and verified in production. Free-tier limits change often — re-check each
> provider's current terms before relying on a number in this doc.

## The honest Vercel constraint: cron is not always-on

Vercel is a good home for the web UI, API routes, and scheduled *triggers*.
It is **not** a server that runs your program continuously:

- **No daemon.** There is no long-lived process between requests. Code runs
  only when a request (or a cron invocation) arrives, then stops.
- **Cron = scheduled HTTP call.** A Vercel Cron job simply invokes one of
  your routes/Functions on a schedule (e.g. daily). It does not keep
  anything warm, poll anything, or watch anything between invocations.
  Schedule granularity and the number of cron jobs depend on the plan —
  check the current plan limits before designing around hourly jobs.
- **Function time limits.** Each invocation must finish within the
  platform's execution-time limit for the plan/runtime. Long jobs — video
  rendering, bulk generation, slow scraping — do not belong in a Function.
- **Ephemeral filesystem.** Anything written to disk during an invocation
  can vanish afterwards. State must live in an external store (database,
  KV, object storage), never in local files or in-memory variables.
- **Invocations can repeat or be missed.** Treat every cron-triggered job
  as at-least-once: make it idempotent (dedupe keys, "already drafted for
  date X" checks) so a duplicate run creates no duplicate drafts, and make
  a missed run harmless (the next run catches up; nothing time-critical
  depends on a single invocation).
- **No background threads after the response.** If work must continue
  after responding, hand it to a real queue/worker — do not assume a
  fire-and-forget promise keeps running.

What this means for the design: Vercel **schedules and coordinates**;
heavy or long work runs elsewhere (the founder's PC, a small always-on
worker/VM if one is ever justified, or a CI job used within its terms).
If a feature needs true always-on behaviour (live polling, websockets,
minute-level reactions), it needs that worker — cron cannot fake it.

## Architecture

```
                 ┌──────────────────────────────────────────────┐
   Vercel Cron ─▶│ API route: "plan today" (idempotent)         │
   (schedule)    │  - reads calendar/queue from external store  │
                 │  - asks an LLM for DRAFTS only               │
                 │  - stores drafts as status=pending_review    │
                 └──────────────┬───────────────────────────────┘
                                ▼
                 ┌──────────────────────────────────────────────┐
                 │ Review inbox (web UI, authenticated)         │
                 │  human edits / approves / rejects each item  │
                 └──────────────┬───────────────────────────────┘
                     approve    ▼    (exact text + media + audience)
                 ┌──────────────────────────────────────────────┐
                 │ Publisher adapters (one per platform)        │
                 │  official APIs / scheduler only, rate-limited│
                 └──────────────┬───────────────────────────────┘
                                ▼
                 ┌──────────────────────────────────────────────┐
                 │ Metrics pull (cron) → store → weekly report  │
                 │  draft for human review, like everything else│
                 └──────────────────────────────────────────────┘

   Reel pipeline (offline, not on Vercel):
   script JSON ─▶ growth-service/reel/make-reel.mjs ─▶ MP4 + captions
                  (Kokoro TTS or placeholder, FFmpeg 9:16)   + metadata
                  ─▶ human watches it ─▶ human posts it
```

Rules baked into the architecture:

1. **Drafts are the only automated output.** Generation, scheduling
   suggestions, and metrics summaries are automated; publishing is not.
2. **State lives outside Vercel Functions** (DB/KV/object storage), keyed
   so re-runs are idempotent.
3. **One adapter per platform**, using official APIs or a scheduler the
   platform permits. No browser automation against a platform's terms, no
   credential sharing, no fake engagement.
4. **Every item carries provenance**: prompt/script, model/tool used,
   AI-disclosure text, who approved it, when, and where it was posted.
5. **Kill switch**: one env flag (below) stops all generation and
   publishing immediately, without a redeploy of code logic.

## Deploy steps

1. Create/select the Vercel project; connect the repo and set the
   production branch deliberately (do not auto-deploy experimental
   branches to production).
2. Provision external state (database/KV + object storage for media) and
   note its connection strings for env vars. Do not store state in the
   repo or on Function disk.
3. Set the env vars below in Vercel (Production; use separate, weaker
   values for Preview). Never commit real values; `.env.example` holds
   names only.
4. Add cron entries in `vercel.json` pointing at the planning/metrics
   routes, within the plan's cron limits. Protect those routes: verify
   the cron secret header and reject unauthenticated calls.
5. Deploy to Preview first. Verify: cron route rejects calls without the
   secret, a manual trigger creates *drafts only*, re-triggering creates
   no duplicates, and the kill switch stops generation.
6. Promote to Production. Trigger one real run, review the draft in the
   inbox, and confirm nothing was posted or sent anywhere.
7. Only then enable a publisher adapter, one platform at a time, with the
   human gate in front of it.

### Environment variables

| Variable | Purpose | Notes |
|---|---|---|
| `CRON_SECRET` | Authenticates Vercel Cron calls to job routes | Long random value; rotate if leaked |
| `GROWTH_KILL_SWITCH` | `1` = stop all generation/publishing | Checked first in every job |
| `DATABASE_URL` / KV + storage keys | External state and media storage | Names depend on provider chosen |
| `OPENROUTER_API_KEY` | Draft generation (OpenRouter) | Server-side only |
| `GEMINI_API_KEY` | Draft generation / multimodal (Gemini) | Server-side only |
| `GROQ_API_KEY` | Fast draft generation (Groq) | Server-side only |
| `BUFFER_ACCESS_TOKEN` | Optional scheduler adapter (Buffer) | Only if Buffer is actually used |
| `APP_BASE_URL` | Canonical URL for links in drafts/reports | No trailing slash |
| `AI_DISCLOSURE_TEXT` | Default disclosure line for AI-assisted posts | See disclosure section |

Secret hygiene: server-side variables only (never a `NEXT_PUBLIC_` /
client-exposed prefix), least-privilege keys per provider, separate keys
for Preview vs Production where the provider allows it, and immediate
rotation if a key is ever pasted into chat, a commit, or a log.

## Human gates: post / send / pay

These three actions are **never** autonomous, at any confidence level:

| Action | Gate |
|---|---|
| **Post** (social, blog, store listing, release note) | Human sees the exact final text, media, platform, and audience, and explicitly approves that item. Approving a batch approves only the items shown. |
| **Send** (email, DM, comment reply, outreach) | Same: exact recipient + exact message approved per send. No bulk unsolicited sending, ever (see anti-spam below). |
| **Pay** (ads, subscriptions, API credits, prizes, refunds) | Human confirms amount, payee, and purpose, and completes checkout/payment themselves. The system may prepare a summary; it never holds or enters card/bank credentials. |

Also always human: CAPTCHAs, OTPs, passwords, account creation, identity/
bank/tax details, and accepting any platform's terms. If a step needs one
of these, the job stops and asks — it does not work around it.

## Free tools and their real limits

"Free" below means a free tier or open-source self-hosting exists; every
one has limits that will bite at scale. Verify current terms/pricing
before building on any of them.

| Tool | Use here | Free-tier reality / limits |
|---|---|---|
| **OpenRouter** | One API for many LLMs; `:free` model variants for drafts | Free models are rate-limited (requests/min and /day, lower without purchased credits), can be slow or unavailable, and the free catalogue changes. Paid models need credits — buying them is a *pay* gate. |
| **Gemini (AI Studio)** | Drafts, summarisation, image understanding | Free tier has per-minute/per-day request and token caps that vary by model; availability and quotas change. Check what data-use terms apply to free-tier prompts before sending anything private. |
| **Groq** | Very fast text generation for drafts | Free tier caps requests/tokens per minute and per day per model; model lineup rotates. Great latency, small quota — design for "a few drafts a day", not bulk. |
| **Kokoro** (TTS) | Reel voiceover, run locally | Open-weight model (check the model licence), ~82M params, runs on CPU — but it is *your* compute: install, model download, and render time are on the local machine. Voice quality/Indian-English fit must be listened to before use; no cloud quota, no support. |
| **Remotion** | Programmatic video (alternative/complement to FFmpeg) | Source-available, **not** blanket-free for companies: free for individuals and very small teams under its licence, paid company licence beyond that. Check the current licence against SanRemes' size/revenue before commercial use. Rendering is local/CI compute. |
| **Buffer** | Optional scheduled posting | Free plan historically allows a small number of channels and a capped queue of scheduled posts per channel, with limited analytics. Anything beyond that is a paid plan — a *pay* gate. Buffer does not remove the human approval gate. |

Design consequence: the engine produces a handful of reviewed drafts per
day, not volume. If a plan needs hundreds of generations/posts a day, it
needs a budget decision from a human first — not a workaround (no
multi-account quota evasion, no temp accounts, no scraping around limits).

## AI disclosure

- Label AI-generated or AI-assisted content where the platform requires it
  **and** where a reasonable viewer would want to know: on-screen text for
  synthetic voice/video, a caption line for AI-written posts, and the
  platform's own "AI-generated" toggle when one exists.
- Synthetic voice: only voices we have the right to use (our own clone
  with consent, or a stock/model voice under its licence). Never imitate
  a real person.
- No fake testimonials, reviews, user counts, screenshots, or "results".
  Product captures must show the real product; placeholder media is
  labelled as placeholder and never posted as if real.
- Keep provenance (script, tools, model, disclosure text, approver) with
  each item — the reel pipeline writes this into its output metadata JSON.
- Default line (adapt per platform, keep it honest):
  *"Made with AI assistance (script/voice/edit); reviewed by a human
  before posting."* — only claim the parts that are true for that item.

## Fundraising checklist

Donations/grants fund development; they are not sales and not investments
(see the securities warning). A human completes every account, tax, and
bank step.

- [ ] **GitHub Sponsors** — confirm eligibility for the account/country,
      complete identity/tax/bank onboarding personally, write tiers as
      *thank-yous* (recognition, updates), never equity, revenue share,
      or guaranteed features/dates. Add `FUNDING.yml` only once live.
- [ ] **Ko-fi** — create the page personally, connect payout method,
      check current platform/payment fees, set honest goal text ("covers
      hosting/signing costs"), and confirm tax treatment of receipts.
- [ ] **NLnet** (and similar open-source grants) — check the current call,
      eligibility (open-source licence, public benefit, deliverables),
      deadline, and reporting duties before applying; budget the work
      realistically and only promise deliverables that will actually ship.
- [ ] For every channel: consistent project description, what funds are
      used for, no inflated user/revenue claims, and a public thank-you/
      update cadence a human actually maintains.
- [ ] Record income properly for tax; get local professional advice once
      amounts are non-trivial.

## No spam, no securities promises

- **No spam.** No bulk unsolicited email/DMs, no bought/scraped contact
  lists, no posting the same content across communities against their
  rules, no fake accounts, engagement bait farms, or bought followers/
  reviews/downloads. Outreach is individual, relevant, opt-out-respecting,
  and human-approved per send. Respect each platform's terms and rate
  limits; a limit is a stop sign, not a puzzle.
- **No securities promises.** Never offer or imply equity, tokens, profit/
  revenue share, interest, or financial return in exchange for money —
  in posts, DMs, sponsor tiers, or grant text — without qualified legal
  advice and a lawful structure. Donations are gifts, sponsorships are
  support, grants are grants. If someone asks to "invest", that is a
  human + lawyer conversation, not a growth-engine workflow.

## Reel pipeline

`growth-service/reel/make-reel.mjs` turns a script JSON into a 9:16 reel
(Kokoro TTS if configured, otherwise a clearly-labelled placeholder
track; FFmpeg render with captions; disclosure metadata in the output
JSON). It never posts anything. See `growth-service/reel/README.md`.
