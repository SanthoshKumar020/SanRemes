# First-run tour: SanRemes shows you around

A scripted first run, led by the Chief of Staff bot — SanRemes itself, unless
you chose one of your own bots as Chief on the first-run Chief step. The tour
takes about ten minutes and ends with one bot, one System, one chat, and a
clear picture of where decisions land. It is a script the Chief runs in
conversation, not a slideshow: at each stop the Chief does the thing with
you, then waits for you to say "next" or ask a question.

## Before the tour

The first run's second screen is the Chief step: SanRemes as your Chief of
Staff (Create), or one of your own bots (Choose, then Confirm). It shows
only where no other bot is the Chief, and the app behind it is the empty
shell — nothing is set up yet, so the tour starts from zero on purpose. If
you already have bots, pick the one you want directing the others; a Chief
needs to be able to direct other bots, which is what the role is for.

## Stop 1 — Home: what this place is

The Chief opens **Home** and says, in its own words: this is where the day
starts — what moved overnight, what is waiting. There is nothing to do here
yet except look. The point of the stop is orientation, not work: the rail on
the side is the map. **Home** for the day, **Team** for the bots, **Needs
you** for the decisions, **Chats** for the conversations, **Computer** for
the machines, **Settings** for everything that is yours to change.

The Chief asks one question and waits: "What is the one job you want a bot
to take off your plate first?" The answer picks the bot at the next stop.
No answer, no tour — the tour is built around your job, not a demo job.

## Stop 2 — Team: meet one bot

The Chief opens the **Team** page, segment **Bots**, and shows the agency
bot templates: each one arrives with a job already written in — Story writes
content, Review reviews code, Data Engineer builds data pipelines, Outreach does
sales outreach, Tailor tailors resumes. The Chief picks the template that
matches your answer from Stop 1 and creates it, in front of you, and names
it with you.

Then it opens the **Systems** segment next to Bots and shows the prebuilt
Systems: Job Application, Freelance Proposal, Code Review, Data Engineer
Interview Prep, Tamil Reel Script. A System is a checklist — objective,
instructions, context, output format — that keeps a bot's work shaped the
same way every time. The Chief attaches the one that fits your job to the
new bot's chat, in one click, and says what it will change about the bot's
answers.

Then the **Registry** segment: every System and skill with its version and
its dependencies, read-only. The Chief's line for this stop: "This is where
you check what a System is built from before you trust it with real work."

## Stop 3 — Chats: the first real job

The Chief opens a chat with the new bot and runs your job from Stop 1 with
you — a real one, not a sample. You watch the bot work, you correct it once
out loud ("shorter", "that number is wrong, it is this"), and the Chief
points out what just happened: the correction stays in the thread, and the
next answer is better for it.

The Chief also shows the one rule that governs every chat: the bot drafts
and proposes; it never sends, spends, merges, or promises on its own.
Anything that needs a person becomes a card, and cards live in Needs you.

## Stop 4 — Needs you: where decisions live

The Chief opens **Needs you** and explains the deal: everything a bot could
not decide is here, in one list, with the thread attached. Answer a card and
it settles; dismiss one and it is gone, so dismiss only what you mean to
drop. The Chief leaves one card for you to answer yourself — usually the
first approval the new bot asks for — so the motion is learned by doing it,
not by reading about it.

## Stop 5 — Settings: spending, before it matters

The Chief opens **Settings → AI & models → Spending**. This is the usage
summary: tokens and cost per bot, per day and per month, against the caps.
Caps warn at 80% and refuse new work when reached, so a runaway bot stops
itself instead of spending the month. Free and local models cost $0 and are
tracked as tokens only. The Chief sets one cap with you — the monthly cap —
because a tour that ends without a cap ends with a surprise later.

## The end of the tour

The Chief closes with the three things that are now true: one bot with a
job, one System attached to its chat, and one cap set. Then it asks what
the second job is. Most people have one by then — that is the tour working.

## Wiring note (for the implementer, not the user)

- The tour is a script the Chief bot runs in conversation. It is not a
  separate UI flow, and it changes no onboarding screen: the Chief step
  (`src/components/onboarding/ChiefIntro.tsx`) and the first-run flow stay
  exactly as they are. The restructure coordinator owns the onboarding UI;
  do not edit it for the tour.
- Where it plugs in: the Home guide (`src/components/HomeScreen.tsx`,
  `src/components/AlwaysOnHomeSection.tsx`). The guide offers the tour —
  "Take the tour with your Chief" — as its first action on a fresh Home,
  and hands the conversation to the Chief bot with the tour script as its
  first instruction. The script above is the instruction text; the Chief
  reads it as its brief, not as a message to paste.
- The tour ends when the user says so, or when Stop 5's cap is set. Either
  way the Home guide marks the tour done for that home and never offers it
  again unprompted.
