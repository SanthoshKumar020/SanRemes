# Start a company — first run

SanRemes is a local-first app for running a company with a team of AI agents. This is the primary
first-run path: **Home → Start a company → goal → pack → proposal → connect the required tools
(skip the optional ones) → company overview → Meet the team → first milestone.**

Nothing starts before you accept the proposal. You approve the team, and you approve the tools it
may use.

Before you begin, make sure a model is ready: GitHub Copilot's free plan (sign in with GitHub in
the app, no card) or a free Groq API key both work to start — see the
[Quick start](../README.md#quick-start). No paid subscription is needed to try this path.

## 1. Home → Start a company

On **Home**, choose **Start a company** — "Hire your team, connect their tools, put them to work,
then meet the team."

## 2. Say the goal, pick a pack

- **What should this company do?** Write the goal in your own words, for example "build a booking
  app for vets, with payments and reminders."
- **Company name (optional).** Leave it blank and SanRemes names the company from the goal.
- **Kind of company (the pack).** Pick one of the five starter packs, or let SanRemes suggest the
  one that matches your goal:
  - **Software company** — ships an app, from code to release. Roles: Coordinator, Developer, QA,
    DevOps, Designer. Required tool: GitHub.
  - **Data company** — turns raw data into answers people trust. Roles: Coordinator, Data
    Engineer, Analyst, QA. Required tool: Google Sheets.
  - **Marketing company** — gets the word out and measures what lands. Roles: Coordinator,
    Strategist, Copywriter, Designer, Analyst. Required tool: Notion.
  - **Student** — gets the study done and the application sent. Roles: Resume Reviewer, Study
    Planner, Research Assistant, Application Writer. Required tool: Google Docs.
  - **Small business** — keeps the shop running, from invoices to replies. Roles: Invoicing,
    Social Media, Bookkeeping Assistant, Customer Support Writer. Required tool: Stripe.

  How well each pack's tools connect today is listed per tool in
  [connector-matrix.md](connector-matrix.md). No pack requires an experimental or broken
  tool; those are optional and labelled as such in the wizard.

Choose **See the proposal**.

## 3. Review the proposal

The Coordinator proposes, from the pack you picked:

- a **Mission** (editable),
- the **Team** — each role and what it focuses on; remove a role you do not want (at least one
  role stays),
- the **Tools** checklist, each marked **Required** or **Optional**,
- the **First milestone** (editable) — for example "First working version in the room, reviewed
  by QA" for a software company.

Edit anything before you accept. **Back** returns to the goal. **Accept proposal** moves on;
accepting does not connect any tool and does not give the team your passwords.

## 4. Choose a working folder (software and data packs)

Software and data teams work in a folder. SanRemes shows a default folder; choose another folder,
type a path, or **Skip for now**. Marketing, student and small-business teams skip this step.
Bots can only change files
inside the chosen folder, and only after you approve each change.

## 5. Connect the required tools — skip the optional ones

Connect the tools the team needs. Required tools work best connected now; the rest can wait, and
the team asks if it gets stuck.

- **Connect {app}** opens that app's own sign-in page in your browser. Sign in there — the team
  never asks for a password in chat.
- After signing in, come back and choose **Check again** so SanRemes sees the new connection.
  Connected tools show **Connected**.
- Optional tools can be skipped entirely on first run. Even a required tool can be left for
  later: choose **Continue with limited tools** and the team starts with what it has.
- A connection is granted only to the roles that use that tool (for example, GitHub goes to the
  Developer, QA and DevOps seats, not to the Designer). You can revoke a grant later from the
  company overview (step 6).

How a tool connects depends on the app. Where a provider offers a free official MCP server,
that is the wizard's primary **Connect {app} free** button: it adds the provider's server,
opens the provider's own sign-in, and needs no key. The wizard and the company overview read
both inventories — free MCP servers and Apps accounts — so a tool connected either way shows
**Connected** in the wizard, the overview and Apps alike. Connecting through Apps (the Composio
sign-in, which needs your own Composio project key or a broker you configured — none is built
in) is the advanced secondary under **Connect another way**. Composio itself is an optional
extra you enable with your own project key ([composio.md](composio.md)), and the self-hosted
Connector Hub is an advanced option ([connector-hub.md](connector-hub.md)).
Some tools are limited, experimental or broken. Limited tools need extra setup first (your own
Google Cloud project for the Google tools, a registered Slack app, your own Composio key for
Sentry and Stripe); their rows say so and are safe to skip for now, including the limited
required tools (Google Sheets, Google Docs, Stripe) — continuing with limited tools is the
expected route there. Experimental tools (for example BigQuery, Google Analytics and Vercel)
and broken ones (Figma) are never required: they sit in the optional list, labelled, and
skipping them is the expected route. Per tool: [connector-matrix.md](connector-matrix.md);
the short version: [known-limitations.md](known-limitations.md).

## 6. Company overview

When the team starts, SanRemes creates one bot per role and a room for the company. Your
companies are listed on **Home** under **Your companies** — that list is the company overview:
the pack, the roster, the workspace folder, and each connected tool with the roles it is granted
to and a **Revoke** option. From there you can **Open the room**, **Meet the team**, open the
workspace, or open the folder.

## 7. Meet the team

Choose **Meet the team** (on the final setup screen or from the company overview) to open the
company room's team meeting view, or **Open the room** to go straight to the room chat. Introduce
yourself, restate the goal in your own words, and point the team at the first milestone.

## 8. First milestone

The first milestone from the proposal is the team's first target — for example a first working
version reviewed by QA, a first pipeline run with a checked dashboard, or a first campaign draft
ready to review. The team works in its room; progress shows in Activity and Results. Review what
comes back, answer questions the team asks, and approve or reject proposed changes — you stay in
charge of what ships.

## If something goes wrong

**Skip a tool.** On the connect step, just do not connect it. Choose **Continue with limited
tools**; the team starts without it and asks if it gets stuck. Optional tools are safe to skip on
first run, and a required tool can be connected later.

**Cancel an OAuth sign-in.** Close the sign-in tab or cancel on the provider's page. Nothing is
connected and nothing is granted. Back in SanRemes, choose **Check again** to refresh the list,
then either **Connect {app}** again or continue with limited tools. Never paste a password into
chat to work around a cancelled sign-in — connecting always happens on the app's own sign-in page.

**A bot is blocked on a tool.** The request appears in **Needs you** as "{company} needs {app}",
saying what the bot was trying to do. You have three choices:

- **Connect {app}** — runs the app's own sign-in, then the bot can proceed.
- **Do this another way** — tell the bot another way to do it, for example by exporting drafts
  instead of connecting the app.
- **Skip** — the bot drops that step and carries on with the rest.

**A step fails with an error message.** The wizard shows the error at the top and stays on the
same step. Fix the cause (for example, finish the sign-in, or pick a folder) and try again, or
go **Back** and adjust the goal, pack or proposal. Closing the wizard before accepting the
proposal starts nothing.

**You connected the wrong account, or want a tool taken away.** Use **Revoke** next to the tool in
the company overview on Home to withdraw that grant from the team, and disconnect the account
itself from **Connected apps**.

## Related

- [Connector matrix](connector-matrix.md) — every pack tool: Working, Limited, Experimental
  or Broken, by its real connection path.
- [Known limitations](known-limitations.md) — what is limited, gated or still being hardened.
- [Free MCP servers](free-mcp-servers.md) — the free connected-apps path.
- [Connect apps through Composio](composio.md) — the optional own-key path.
- [Connector Hub](connector-hub.md) — the advanced self-hosted option.
