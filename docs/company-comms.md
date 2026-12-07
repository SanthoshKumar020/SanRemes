# Company comms — Comms Hub (Start a Company, slice 3)

One person runs a whole company inside SanRemes. The Comms Hub is where the
company is reached: a shared inbox, chat bridges, meet/call, and the honest
phone-number alternative. It builds on the real `server/email/` (IMAP/SMTP +
Gmail draft policy) and on departments from slice 1. It never fakes a
working inbox or phone number.

## Shared inbox

- `GET/POST /api/companies/:id/comms/inboxes` — one inbox per company
  (`support@`, `sales@`, …). Addresses are routing keys, not mailboxes:
  real mail lives in the founder's connected mailbox (Connected apps,
  per-user BYO-OAuth for Gmail/Outlook — there is no shared SanRemes OAuth
  client, because Gmail read scopes on a shared client would trigger
  Google verification + a paid CASA assessment).
- Rules (`…/inboxes/:inboxId/rules`) route by address first, then keyword,
  to a department. The Inbox bot triages real mail through the `EMAIL_*`
  tools; messages typed in here are labelled `source: manual-test`.
- Replies are drafted by the owning department's bots and sent only after
  the founder approves: `draft → approved → sent`. Send uses the real
  `server/email/` SMTP path from a connected mailbox; with no mailbox the
  send is refused (503) and the draft is marked `blocked` with the exact
  reason. Nothing is ever reported as sent when it was not.
- Custom-domain inbox: Zoho Mail Forever Free is ₹0 (1 domain, ≤5 users,
  5 GB each) but web-only — no IMAP, so SanRemes links out to Zoho webmail
  instead of reading it in-app. Paid: Workspace from ₹99/user/month,
  Microsoft 365 Basic from ₹170/user/month, plus GST.

## Chat bridges — surface + official only

- Telegram: the bridge lives in `sanremes-web` (Vercel webhook →
  Cloudflare tunnel → the laptop's Bot API). The hub shows what the desktop
  app can verify (desktop notifier chat id, Bot API on + acts-as-owner for
  the company's main bot) and lists the remaining setup steps as owed —
  BotFather token, tunnel, Vercel variables, webhook registration. A bot
  cannot message anyone first.
- WhatsApp: official Cloud API only. The cost is shown before sending
  (marketing ₹0.8631, utility/auth ₹0.1150 per delivered message; first
  1,000 service replies/month free) and the send endpoint hard-stops (409)
  until the Meta + Vercel setup exists. Unofficial automation
  (Baileys/whatsapp-web.js) is never wired — it breaks WhatsApp's ToS and
  can permanently ban the number. Migrating a personal number makes it the
  bot's number: it stops working in the normal WhatsApp app.

## Meet / video call

- Jitsi first: `POST …/comms/meetings` with `platform: jitsi` creates a
  real `https://meet.jit.si/<room>` room (free, no time limit) and opens it
  embedded in the app. Google Meet / Teams / Zoom are link-out: the founder
  pastes their own link (validated by host), free group calls up to 60 min
  (Meet/Teams) or a 40 min cap (Zoom). Notes are recorded on the meeting.
- The user's PC has no mic/camera: the UI says so — join muted, camera
  off, screen-share and text chat only. The existing notes-only meeting bot
  is untouched; this adds real meet/call, it does not replace the bot.

## Phone numbers — not built, honest alternative instead

There is no free phone number that receives calls/SMS in India (Google
Voice is impossible from India; TextNow is a US VoIP number needing a VPN,
reclaimed after inactivity, no OTPs). The hub shows no number — ever — and
instead shows the paid upgrade (Plivo India number ₹200/month +
₹0.38/min + KYC + TRAI DLT; Twilio from $1.15/month for an international
number only) plus a draft-and-user-sends fallback: the company drafts the
SMS or call script, the founder sends it from their own phone.

## Wiring

Routes live in `server/routes/comms.ts` and are listed in `ROUTES` in
`server/routes/table.ts` — `server/index.ts` is untouched (1 line of
headroom). State lives in `comms.json` (`server/comms-store.ts`); wire
types in `shared/comms.ts`; pure logic (Jitsi URLs, WhatsApp cost, routing,
bridge steps) in `server/comms.ts`; UI in
`src/components/company/CommsHub.tsx`, mounted from `CompanySection`.

## Measuring it

`node scripts/verify-comms.ts` runs the scripted end-to-end check and
prints one JSON summary: inbox routing, draft → approve → send (refused
without a mailbox, with the reason), a live HTTP check of the Jitsi room
URL, WhatsApp cost figures, Telegram status, and the phone panel.
