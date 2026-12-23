# Telegram bridge — scan, link, check in from your phone (experimental)

> **Experimental, not live-tested yet.** This bridge has not been verified
> against a real Telegram account and a deployed relay end to end. Treat
> the first link as a test: if something looks wrong, unlink (below) and
> report what you saw.

The Telegram bridge lets you check on SanRemes from Telegram and get pinged
when it needs you. There is **no bot for you to create and no token to
paste**: one shared bot, run by the project through a small hosted relay,
does the talking. You scan one QR code and you're linked.

## Link your Telegram (the normal way)

1. In SanRemes, open **Settings → Connected apps → Telegram**.
2. Click **Enable Telegram**. A QR code appears.
3. Scan it with your phone camera (or open the pairing link under it).
   Telegram opens the SanRemes bot's chat.
4. Tap **Start** in that chat.
5. Come back to Settings — it flips to **Linked to @yourname** by itself.
   No code to type; the pair code shown under the QR is only a fallback if
   the link won't open.

The QR is short-lived and single-use. If it expires, click **Refresh QR**
and scan the new one. **Cancel** throws the pairing away.

If Settings says **"Relay not set up yet"**, the hosted relay isn't
reachable from this computer yet — there is nothing for you to fix and no
token you should go looking for. Click **Retry** later, or use your own
bot under Advanced (below) if you run one.

## Commands in Telegram

Send these to the bot chat:

| Command | What it does |
|---|---|
| `/help` | Show the command list |
| `/status` | What's running now |
| `/companies` | Your companies and their state |
| `/needs` | What needs you |
| `/ask …` | Ask a question, e.g. `/ask how is the launch going?` |
| `/pause` | Pause Telegram pings |
| `/resume` | Resume Telegram pings |
| `/unlink` | Unlink this Telegram account |

In Settings → Connected apps → Telegram you also choose the pings:
**Ping me when it needs me** (approvals and questions) and **Ping me on
milestones** (big steps finished). `/pause` silences both until `/resume`.

Only the linked Telegram account can use the bot. Anyone else who messages
it gets nothing — commands from other accounts are ignored, not answered.

## Unlink

Either send `/unlink` in the bot chat, or click **Unlink** in Settings.
The link is revoked immediately: the bot stops answering that account and
pings stop. Linking again is the same scan as the first time.

## Privacy and security — read this part

- **Your messages pass through Telegram and the relay.** Command text
  (`/ask …`) and the replies travel Telegram's servers and the hosted
  relay on their way to and from your computer. Don't send passwords,
  tokens, or anything you wouldn't put in a normal Telegram chat.
- **The relay holds the bot token, your computer never does.** In the
  scan-only setup there is no Telegram credential on your machine or in
  the app to leak. The relay only routes between Telegram and linked
  SanRemes installs; it cannot read your files or drive your bots beyond
  the commands above.
- **The QR code is a credential until it expires.** Anyone who scans it
  and taps Start first becomes the linked account. Don't share screenshots
  of the pairing screen; if you did, click **Cancel** (or **Refresh QR**)
  so that code dies, and check the linked username is yours.
- **Check the linked name.** Settings shows **Linked to @username**. If
  that isn't you, unlink at once and link again.
- **Pings carry summaries, not secrets.** Needs-you and milestone pings say
  what is waiting, not the contents of your work — but they still land on
  your phone's lock screen like any Telegram message. Use `/pause` when
  that matters.

## For the owner: deploying the relay

The relay is the small hosted service between Telegram and desktop
installs. It exists so normal users never create a bot or handle a token.
Deploy it once; every install links through it.

1. **Create the bot yourself.** In Telegram, talk to
   [@BotFather](https://t.me/BotFather), send `/newbot`, and follow the
   prompts. BotFather gives you the bot token. That token is yours alone:
   it is set by you, by hand, in the host's dashboard — **never commit it
   to the repo, never ship it in the app, never paste it into chat, issues,
   or docs.**
2. **Deploy the relay service** on any small host — Render, Fly.io, or
   Railway all fit:
   - Render: New → Web Service, point it at the relay code, deploy.
   - Fly.io: `fly launch` in the relay folder, then `fly deploy`.
   - Railway: New Project → Deploy from repo, pick the relay service.
3. **Set the environment on the host** (dashboard → Environment / Secrets,
   not a file in the repo):
   - `TELEGRAM_BOT_TOKEN` — the token BotFather gave you. Required.
   - `TELEGRAM_WEBHOOK_SECRET` — a long random string you invent, if the
     relay build asks for one, so only Telegram can post updates to it.
   - `PORT` — only if the host doesn't inject one itself.
4. **Point Telegram at the relay** (webhook URL on the host's public HTTPS
   address) and point desktop builds at the relay's URL, per the relay
   service's own README.
5. **Test with your own account first**: Settings → Connected apps →
   Telegram → Enable, scan, `/status`, `/needs`, `/pause`, `/resume`,
   `/unlink`. Until that passes on a real phone, the bridge stays
   "experimental, not live-tested" in these docs.

**Rotating or revoking the relay token:** in BotFather, `/revoke` kills
the current token and issues a new one. **Warning: revoking breaks the
bridge for everyone until the new token is set** — update
`TELEGRAM_BOT_TOKEN` in the host dashboard and redeploy/restart the relay,
then re-test the scan flow. Do this immediately if the token ever leaks;
a leaked bot token lets anyone impersonate the bot.

## Advanced: use your own bot (optional)

If you'd rather not use the shared relay, Settings → Connected apps →
Telegram → **Advanced: use your own bot** lets the bridge run through a
bot you created:

1. In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot`,
   and copy the token it gives you.
2. Turn on **Advanced**, paste the token, and click **Save & enable**.
3. Scan the QR / open the link and tap **Start**, same as the normal flow.

The token is stored on this computer and is write-only in the UI — it is
never shown again after saving. **Remove token** in Settings deletes it
and unlinks. **Warning:** if that token ever leaks, revoke it in
BotFather (`/revoke`) — the old token stops working everywhere at once,
including here, until you save the new one. Never share the token, commit
it, or paste it anywhere except this one field.
