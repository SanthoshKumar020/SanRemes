# Soft-launch checklist — first 5–10 real users

A maintainer checklist for putting SanRemes in front of a small number of
real people, watching them try the primary first-run path, and learning
where it breaks — before any wider announcement. It is a recruiting and
observation script, not a marketing plan.

**This document sends nothing.** The outreach text below is templates
only. A person reviews, personalises and sends each message themselves,
one at a time, to people they have a reason to contact. Nothing here
authorises bulk messaging, scraping contacts, or automated DMs.

## Say this plainly, every time

Do not recruit anyone without telling them, up front:

- SanRemes is **early**. First-run setup is still being hardened and
  rough edges are expected — that is the point of the session.
- The **Windows installer is unsigned**, so Windows SmartScreen shows
  "Windows protected your PC" / "Unknown publisher". They should only
  continue with a file downloaded from the official SanRemes GitHub
  releases page, then choose **More info → Run anyway** (see the
  [README Quick start](../README.md#quick-start)). macOS and Ubuntu
  24.04 x64 run from source; there is no published DMG, `.deb` or
  AppImage.
- The directory holds **322 bot templates**, not 322 live bots already
  running or already connected to anyone's accounts. A template is a
  starting point the user adds, configures and grants tools to.
- **Connectors are not live-tested** against real accounts yet. The
  per-tool status (Working / Limited / Experimental / Broken) comes
  from reading the code paths — see
  [connector-matrix.md](connector-matrix.md). Some tools need extra
  setup (a Google Cloud project, a registered Slack app, or the user's
  own Composio project key), and Figma does not connect from SanRemes
  today. A tester may hit a tool that does not connect; that is a
  finding, not their failure.
- A model is required: GitHub Copilot's free plan (sign in with GitHub
  in the app, no card) or a free Groq API key. No paid subscription is
  needed for the session, and nobody should buy anything to take part.
- **No bought reviews, no bought stars, no review-for-reward.** Do not
  ask for a GitHub star, a store review, a testimonial or a public post
  as part of recruiting, and never offer money, gifts or favours in
  exchange for one. If someone later chooses to star or write about
  SanRemes on their own, that is theirs to decide, unprompted. What we
  ask for is 20 minutes and honest feedback, including "this confused
  me" and "I would not use this".

The short version of all of the above is [known-limitations.md](known-limitations.md);
link it in every outreach message so nobody has to take the pitch on trust.

## Who to recruit: 5–10 people

Aim for **8–10 recruited, at least 5 completing**, so drop-outs and
scheduling misses do not sink the round. Recruit for the two packs
whose required tool has a free connection path first — Software
(GitHub) and Marketing (Notion) — because those sessions test the
primary path end to end. Mix technical confidence; a round of only
developers will not find the wording problems.

| # | Profile | Pack to try | What this person tests |
| --- | --- | --- | --- |
| 1 | Indie / solo developer on Windows, already has a GitHub account and a small repo | Software | The main path: unsigned installer, SmartScreen, GitHub connect, first milestone on a real repo |
| 2 | Developer who is sceptical of agent tools | Software | Trust: approvals, per-role tool grants, "what can it touch?" — will they let it near a repo? |
| 3 | Non-technical founder or freelancer who markets their own product, uses Notion | Marketing | Plain-language goal → proposal, Notion connect, first campaign draft without jargon |
| 4 | Marketer / content creator who uses Notion daily | Marketing | Whether the team and milestone match how they already plan work |
| 5 | Student or recent graduate, comfortable installing apps, new to agents | Software or Marketing | First-run wording with no prior agent-tool habits to fall back on |
| 6 | Small-business owner or operator (shop, agency, services) | Marketing (or Small business, warned) | Whether "start a company" makes sense outside software. Warn them first: the small-business pack's required tool, Stripe, needs their own Composio key, so continuing with limited tools is the expected route |
| 7 | Windows user who is cautious about downloads (not a developer) | Marketing | The SmartScreen moment and install trust, without a developer's "unsigned is normal" reflex |
| 8 | macOS or Ubuntu user willing to run from source | Software | The source-install path — only if they volunteer for it; do not make source install the price of taking part |
| 9 | Someone who tried a closed agent product (or wanted to) and cares about local-first / own accounts | Either | Whether the local-first, own-keys story is clear and believable |
| 10 | A "second pair of eyes" repeat tester from an earlier round, if one exists | The pack they did not try | Whether fixes actually fixed the thing they hit |

Rules for the list:

- **Real users with a real goal**, however small: a repo they maintain,
  a product they promote, a course they are taking. Invented goals
  produce polite, useless sessions.
- **Not only friends and family.** People who know the maintainer
  soften criticism and push through confusion. At most two of the
  round should be close contacts, and log who they are.
- **Nobody who needs the session to succeed** — no one whose job,
  coursework deadline or business depends on SanRemes working that day.
- **Nobody is asked to connect a work account they are not allowed to
  connect**, a production Stripe account, or an employer's Slack /
  GitHub organisation without permission. A personal account, a test
  repo, a test Notion workspace or a sandbox page is always enough.
- One clear ask, one reminder at most, and a "no" or silence ends it.
  Keep a simple list of who was asked, who agreed, who completed —
  names stay with the maintainer, not in the repo.

## Outreach templates (send nothing automatically)

Personalise the bracketed parts, keep the honest bits, and link
[known-limitations.md](known-limitations.md) (or the README section)
in every version. Replace the release link with the current official
release page; never attach the installer file itself to a message.

### WhatsApp (someone you already talk to)

> Hi [name] — I'm testing something I built and I'd value 20 minutes
> of your honest reaction. It's called SanRemes: a local-first app
> where you start a "company" — a small team of AI bots with roles —
> give it a goal, approve the tools it may use, and meet the team.
>
> Being straight about the state of it: it's early, first-run setup is
> still being hardened, the Windows installer is unsigned (Windows
> will warn you — the steps are in the README), the directory's 322 bot
> templates are starting points you configure, not live bots, and the app
> connections haven't been live-tested against real accounts yet, so
> something may not connect. The honest list is here: [link].
>
> If you're up for it: download from the official release page [link],
> and we'll do a 20-minute call where you install it, create a
> [software/marketing] company around [their real goal], connect
> [GitHub/Notion], and assign the first milestone. I mostly watch and
> take notes. No need to buy anything — the free GitHub Copilot plan
> or a free Groq key is enough — and no ask for a star or a review,
> just tell me where it confused you. If it's not for you, no worries
> at all — just say so.

### LinkedIn (a connection, not a cold blast)

> Hi [name] — I saw [specific, true reason: your post about X / your
> work on Y] and thought you might be a good person to sanity-check
> something I'm building.
>
> SanRemes is an open-source, local-first app for running a small
> company with a team of AI agents: you set the goal, approve the team
> and the tools each role may use, and stay in charge of approvals.
> I'm looking for 5–10 people to try the first-run path for about
> 20 minutes and tell me where it breaks.
>
> Up front, so there are no surprises: it's early, the Windows
> installer is unsigned (SmartScreen steps are documented), macOS and
> Linux run from source, the 322 directory entries are bot templates
> rather than live bots, and connected apps are not live-tested yet — some
> tools are limited or experimental. Details:
> [known-limitations link].
>
> If you're willing, I'd send the official release link and we'd do a
> short call: install, create a company, connect [GitHub/Notion],
> meet the team, assign a first milestone. Honest criticism is the
> whole point; I'm not asking for a star, a review or a post. And if
> the timing is bad, a simple no is completely fine.

Do not send this to people the maintainer has a standing do-not-contact
rule for, do not paste it into groups, and do not follow up more than
once. A connection request plus this message in the same breath is
spam; message existing connections, or let the connection stand on its
own first.

### Email

Subject: `20 minutes to break my early app? (SanRemes soft launch)`

> Hi [name],
>
> I'm [maintainer name], building SanRemes — an open-source,
> local-first app where one person runs a small company with a team of
> AI agents: set a goal, approve the proposed team and the tools each
> role may use, meet the team, assign a first milestone. Approvals
> stay with you; accounts and keys stay on your machine.
>
> I'm recruiting 5–10 people for a soft-launch round before saying
> anything wider. The ask is one 20-minute session: install it, create
> a [software/marketing] company around a goal you actually have,
> connect [GitHub/Notion], and assign the first milestone while I
> watch, take notes and mostly stay quiet.
>
> The honest state of it, so you can decide with eyes open:
>
> - Early software; first-run setup is still being hardened.
> - Windows has the only published installer and it is unsigned, so
>   SmartScreen asks you to confirm (More info → Run anyway) — only
>   for the file from the official GitHub releases page. macOS and
>   Ubuntu run from source.
> - The directory's 322 bot templates are starting points you add and
>   configure, not live bots with access to your accounts.
> - Connected apps are not live-tested against real accounts yet.
>   GitHub and Notion have free official connection paths; some other
>   tools are limited, experimental or (Figma) not connecting today.
>   Full list: [known-limitations link] and
>   [connector-matrix link].
> - A free model is enough: GitHub Copilot's free plan or a free Groq
>   API key. Please don't buy anything for this.
>
> I'm not asking for a GitHub star, a review or a testimonial — bought
> or begged praise would tell me nothing. "I got stuck here" and "I
> wouldn't trust it with that" are the most useful things you can say.
>
> If you're in, reply with a couple of times that suit you and whether
> Windows, macOS or Linux. If not, no reply needed and I won't chase.
>
> Thanks for considering it,
> [name]
> [official release link]

## Before the session

- [ ] Confirm the tester's platform, pack (Software/GitHub or
      Marketing/Notion), and the real goal they will type.
- [ ] Send only the official release link and the known-limitations
      link in advance. Do not pre-teach the wizard; first impressions
      are the data.
- [ ] Ask them to have the required account ready (GitHub or Notion)
      and, ideally, a safe target: a small or test repo, or a test
      Notion page/workspace. Never a production account they cannot
      afford to have touched.
- [ ] Agree screen-sharing and note-taking. Ask before recording;
      screenshots only with permission, and never of passwords, keys
      or private content.
- [ ] Have the log sheet (below) open, plus
      [company-first-run.md](company-first-run.md) for yourself — not
      to read aloud, but to know what *should* happen next.
- [ ] Decide your help rule in advance: stay silent while they think,
      answer a direct question with the smallest hint that unblocks,
      and log every hint. "Unaided" below depends on this honesty.

## The 20-minute first-run script

Times are a guide, not a stopwatch to enforce. If a step eats the
session, that is the finding — log where the time went and stop
gracefully rather than rushing them to a fake finish. The path itself
is documented in [company-first-run.md](company-first-run.md).

### 0:00–3:00 — Install (Windows SmartScreen)

1. Tester downloads the installer from the official GitHub releases
   page — watch whether they can find the right file unaided.
2. They run it. On "Windows protected your PC", watch the reaction
   before saying anything: do they stop, look for **More info**, ask
   whether it is safe? Then confirm the rule together: only continue
   because the file came from the official releases page →
   **More info → Run anyway**. If the file came from anywhere else,
   stop and re-download.
3. Installer finishes (per-user, no admin rights), app opens.
   macOS/Ubuntu testers run from source instead; log the extra time
   and friction separately — do not average it into the Windows time.

Log: download found unaided? SmartScreen reaction in their words?
Install time? Any antivirus or policy block?

### 3:00–5:00 — Model sign-in

Sign in with GitHub for Copilot's free plan, or paste a free Groq API
key. Watch for: confusion about why a model is needed, fear of being
charged, and whether "no card" is believed. A key is pasted into the
app's settings by the tester themselves — never sent to the maintainer,
never shown on a shared screen longer than necessary.

### 5:00–8:00 — Create the company

**Home → Start a company.** Tester writes the goal in their own words,
picks the pack (Software or Marketing), chooses **See the proposal**,
and reviews the mission, team, tools checklist and first milestone.
Watch: do they edit anything? Do they understand that accepting the
proposal connects nothing and shares no passwords? Software testers
also meet the working-folder step — watch whether "bots can only
change files inside this folder, after you approve" lands.

### 8:00–11:00 — Skip a tool, cancel an OAuth, then connect the required tool

This step deliberately exercises the three moves a real user needs:

1. **Skip an optional tool.** Software: skip Vercel, Sentry and Slack
   for now (Vercel is experimental, Sentry needs the tester's own
   Composio key, Slack needs a registered app plus admin approval).
   Marketing: skip Figma (does not connect today) and Google
   Analytics (experimental). The tester should find that optional
   tools never block the team — if they feel they *must* connect
   everything, log the wording that made them feel that.
2. **Cancel an OAuth sign-in once, on purpose.** Start connecting the
   required tool, then cancel on the provider's page or close the
   sign-in tab. Back in SanRemes, **Check again**: nothing should be
   connected and nothing granted. Watch whether the state is obvious
   and whether they trust that cancelling really cancelled.
3. **Connect the required tool for real** — GitHub (Software) or
   Notion (Marketing). Two honest paths exist; use the one the tester
   can actually do, and log which:
   - **Free MCP / direct OAuth (recommended, no extra key):** add the
     provider's official MCP server under **Plugins → MCP servers →
     Add server** ([free-mcp-servers.md](free-mcp-servers.md) — GitHub
     `https://api.githubcopilot.com/mcp/`, Notion
     `https://mcp.notion.com/mcp`), sign in on the provider's page,
     confirm *Connected: N tools*, and grant it to the bots that need
     it under **Bot access**. Note for the log: this gives the bots
     the tool but does **not** flip the wizard row to Connected,
     because the wizard reads the Composio inventory — watch whether
     that mismatch confuses the tester, and finish the wizard with
     **Continue with limited tools** if needed.
   - **Composio with the tester's own key (only if they already have
     one):** the wizard's **Connect {app}** button is the Composio
     path and needs their own Composio project key
     ([composio.md](composio.md)); there is no built-in broker. Do not
     ask a tester to create a paid account for the session. After
     signing in, **Check again** should show **Connected**, granted
     only to the roles that use the tool.
4. If the connection fails: that is a connector finding, not a failed
   tester. Capture the exact error (redacted), continue with limited
   tools, and file it with the connector bug template (below) and
   [connector-live-test.md](connector-live-test.md).

### 11:00–15:00 — Meet the team and assign the first milestone

From the final setup screen or the company overview on **Home**,
choose **Meet the team**. Tester introduces themselves, restates the
goal in their own words, and assigns/confirms the first milestone from
the proposal — edited to something small, safe and checkable:

- Software example: "Read the repo, summarise what it does, and propose
  a plan for [small change]. Don't change files yet." (A read-and-plan
  first milestone proves the GitHub connection and the approval flow
  without risking their code.)
- Marketing example: "Draft a one-page campaign outline for [product]
  in a new Notion page in [test workspace]. Show me the draft before
  anything is published anywhere."

Watch: do they know who to talk to (Coordinator vs a role)? Do they
understand the milestone is theirs to edit? Does an approval card or a
**Needs you** request appear, and can they act on it (connect / do
this another way / skip) without help?

### 15:00–20:00 — First result, then feedback

Let the team produce its first visible output (a summary, a plan, a
draft) or get honestly stuck. Review it together: approve, reject or
redirect one proposed action so the tester feels the control point.
Then stop building and ask the feedback questions below while it is
fresh. Thank them, remind them how to disconnect/revoke (company
overview → **Revoke**; **Connected apps** to disconnect the account),
and leave the app installed only if they want it.

If time runs out before a first result, the session still counts:
log the furthest stage reached and what consumed the time.

## What to log

One row (or one short note) per tester, kept by the maintainer — not
committed to the repo with names or account details in it.

| Field | What to write |
| --- | --- |
| Tester | Profile # from the table above; close contact or not. No account emails or handles in shared notes |
| Setup | Date, SanRemes version, install source (official release / source), OS and version, model used (Copilot free / Groq / local CLI) |
| Pack and goal | Software or Marketing; the goal in their words (paraphrase if private) |
| Stage reached | Install → model → proposal → connect → overview → Meet the team → milestone assigned → first result. Note the exact stage where they stopped, if they did |
| Unaided? | Yes, or each hint given, in order. A hint is any maintainer answer beyond the script; clicking for them ends "unaided" |
| Times | Install, connect, and total, roughly. Note where time pooled |
| Connect path | Free MCP or Composio own key; required tool connected, skipped or failed; optional tools skipped; OAuth cancel behaved as expected? |
| Confusion points | Verbatim quotes where possible: the exact screen and sentence they stumbled on |
| Trust moments | SmartScreen reaction, password/key hesitation, "what can it touch?", approval-card reaction |
| Errors | Exact error text (redacted), stage, and whether **Check again** / retry / continue-with-limited-tools recovered |
| Outcome | Milestone assigned? First result seen? Would they open it again this week, unprompted? |
| Follow-up | Issue links filed, and whether they agreed to be contacted again |

Never log passwords, API keys, tokens, private repo or page contents,
or screenshots containing them. If a secret appears on a shared screen,
stop, have the tester rotate it if it was exposed, and keep it out of
every note and issue.

## Feedback questions

Ask in this order; write down answers in their words before
interpreting them.

1. In one sentence, what do you think SanRemes is for?
2. Where did you first feel unsure what to do next?
3. The SmartScreen warning (Windows): what did you think it meant, and
   what would make you trust — or refuse — the installer?
4. When you connected [GitHub/Notion], was it clear what access you
   were granting, and to which bots? Did cancelling feel like it
   really cancelled?
5. The 322 directory entries are bot templates. Did anything make you think
   they were live bots already connected to accounts?
6. Did skipping the optional tools feel safe, or like you were leaving
   the setup half-done?
7. When the team asked for approval (or got stuck), did you know what
   your choices were?
8. Was the first milestone the right size? What would you assign next,
   if anything?
9. What would stop you using this on a real project next week?
10. What one change would most make you come back?
11. Who else, if anyone, should try this — and what would you warn
    them about first? (A warning they would give a friend is the
    honest headline; do not turn this into a testimonial request.)

## Success criteria for the round

The round succeeds as a *learning* round even if the product fails
some of these — but do not widen the launch until they are met or the
misses are understood and fixed.

- **At least 5 testers reach an assigned first milestone unaided** —
  installed, created a company, handled the connect step (connected
  the required tool, or knowingly continued with limited tools),
  met the team and assigned the milestone — with no maintainer clicks
  and no hints beyond the script. Recruiting 8–10 exists to make this
  reachable despite drop-outs.
- At least 2 of those 5 are Software/GitHub and at least 2 are
  Marketing/Notion, so both required-tool paths are exercised.
- At least 5 testers complete the install, and every SmartScreen
  hesitation is logged with its reason. A tester refusing the unsigned
  installer is data, not a failure to argue with.
- The deliberate OAuth cancel behaves for everyone who tries it:
  nothing connected, nothing granted, state obvious on return.
- Nobody is blocked by an optional, experimental or broken tool:
  skipping always lets the team start.
- No P0 surprises: no data loss, no file changed outside the chosen
  folder, no tool used by a role it was not granted to, no action
  taken without the approval the UI promised, no secret in a log,
  note or issue. Any one of these pauses the round until fixed.
- Median session length at or under ~20 minutes to milestone assigned,
  with the slow step named if not.
- Every confusion point that hit 2 or more testers becomes a filed
  issue (below) with a quote and a stage, before the next round.
- At least 3 testers say, unprompted by a leading question, that they
  would open it again for a real goal — or the round's main output is
  an honest list of why not.

If fewer than 5 reach the milestone unaided, fix the top blocking
stage and run another small round. Do not compensate by recruiting
more people into the same wall, and do not soften the criteria after
the fact to declare success.

## Filing issues from a session

File one issue per distinct problem, while the session is fresh, using
the GitHub issue templates in this repo:

- **First-run feedback** (`.github/ISSUE_TEMPLATE/first_run_feedback.yml`)
  for install, SmartScreen, wizard, proposal, skip/cancel, Meet the
  team and milestone problems — including pure confusion with no error
  message. Quote the tester (with permission, anonymised), name the
  stage reached, and say whether they were unaided.
- **Connector bug** (`.github/ISSUE_TEMPLATE/connector_bug.yml`) for a
  tool that would not connect, connected wrongly, or failed a tool
  call. Name the tool, pack, path (free MCP vs Composio own key) and
  the exact redacted error. Then reproduce it under
  [connector-live-test.md](connector-live-test.md) before changing any
  status in [connector-matrix.md](connector-matrix.md).
- The existing **Bug report** template for everything else.

Before filing: search for duplicates, strip every key, token, password,
email address and private repo/page name from logs and screenshots,
and state the SanRemes version and install source. If the
`first-run` / `feedback` / `connector` labels do not exist in the repo
yet, create them once in the repo's label settings so the templates
apply them.

## Unsigned installer — signing options (researched 23 Dec 2026, nothing purchased)

The Windows installer is unsigned; SmartScreen **More info → Run anyway**
is documented in the README and on the website download section. Routes
to fix it, cheapest first:

1. **SignPath Foundation (free for open source)** — free code signing
   for qualifying OSI-licensed public repos, signed in CI via their
   GitHub Action after a manual approval per release. Publisher shown
   is "SignPath Foundation", not SanRemes. Best fit today: apply at
   signpath.org when ready; needs a code-signing policy doc.
2. **Microsoft Store MSIX (free)** — Microsoft re-signs Store packages,
   no SmartScreen warning; but means packaging as MSIX and Store
   certification, a bigger change than the current NSIS installer.
3. **Azure Artifact Signing (~$9.99/mo)** — not available to individual
   developers in India (individuals: US/Canada only; organisations:
   US/Canada/EU/UK), so not an option for this project today.
4. **OV certificate (~$129–300/yr + hardware token/cloud HSM)** — paid,
   reputation still builds over downloads; EV no longer bypasses
   SmartScreen since 2024, so never pay EV prices for that.

Until one of these lands, keep the SmartScreen steps prominent and
only ever point users at the official GitHub release file.

## Related

- [Start a company — first run](company-first-run.md) — the path the
  script exercises
- [Connector live test](connector-live-test.md) — turning a connector
  finding into a verified status
- [Connector matrix](connector-matrix.md) — per-tool status, not
  live-tested
- [Known limitations](known-limitations.md) — the honest list to link
  in outreach
