# Companion nodes

A paired phone can act as an **agent node**: the desktop asks it to perform a
device-local action, and the phone's answer feeds back into the run. This is
different from the phone as a chat client (the companion web app, or a DM
pairing): a chat client talks to a bot, while a node lets the desktop ask the
phone itself to do something on the phone.

## What a node can do

Four actions, and nothing else:

| Action | What the phone does |
| --- | --- |
| `report` | Sends its current state: battery level when it can read it, whether it is charging and online, and the companion app's version. |
| `ping` | Answers "here" with a fresh report. A liveness check. |
| `notify` | Shows owner-written text (up to 200 characters) on the phone. |
| `vibrate` | Vibrates once, where the phone supports it. |

Camera, microphone, and opening other apps are not node actions. There is no
way to ask a phone for those through this API.

## Approval first

Nothing runs on the phone without the owner's explicit approval on the
desktop:

1. The desktop asks for an action (`POST /api/companion-nodes/:id/actions`).
   It sits in `awaiting-approval`, for at most ten minutes.
2. The owner approves or denies it in **Settings → Devices → Companion
   nodes**. Denied and unapproved actions never reach the phone.
3. The phone collects its approved actions (`GET /api/companion-nodes/me/actions`).
   Collecting marks them dispatched, so a second poll never runs one twice.
4. The phone runs the action and posts the result
   (`POST /api/companion-nodes/me/actions/:actionId/result`). The result —
   including a fresh report for `report` and `ping` — is stored on the node
   and visible on the Devices page.

Approval here is the Devices page, not a chat approval card: node actions are
asked for outside a bot turn, so they do not go through the turn's approval
cards. Wiring a node request into a bot turn's approval card is follow-up
work, not part of this change.

## Registering a node

A phone opts in, either way:

- **From the phone app:** `POST /api/companion-nodes/me/register` with its
  session and the `x-sanremes-companion: 1` + `x-sanremes-companion-device`
  headers live calls already use. Its device id is its session id.
- **From the desktop:** **Settings → Devices → Companion nodes** lists
  paired phones that are not nodes yet, with **Use as a node**; or
  `POST /api/companion-nodes/:id/register`. Only a phone already paired with
  this computer can become a node.

Turning a node off (**Turn off**, or `POST .../enable` with
`{"enabled": false}`) keeps it paired but stops it taking actions, and a
request to an off node is refused. **Remove node** unregisters it and drops
its pending actions; the phone stays paired as a chat client.

## The phone side

The phone app polls `GET /api/companion-nodes/me/actions` with its session
and the companion headers, runs each approved action, and answers with
`POST /api/companion-nodes/me/actions/:actionId/result` carrying
`{"ok": true, "detail": "...", "report": {...}}`. It can also check in with
`POST /api/companion-nodes/me/report` carrying `{"report": {...}}`. A phone
that presents another device's id, or no companion headers, gets 403: the
server only trusts the device id that matches the authenticated session.

## Storage

Nodes and their actions live in `companion-nodes.json` in the data directory
(mode `0600`), in the same file-backed shape as `bot-api-pairing.json`. An
unreadable file is never overwritten with an empty state. The server never
touches the phone: the record is the whole feature on this side, and the
phone app implements the execution half of the contract above.

## Files

- `packages/phone-protocol/src/companion-node.ts` — the wire types.
- `server/companion-nodes.ts` — the registry (store + tests in
  `server/companion-nodes.test.ts`).
- `server/routes/companion-nodes.ts` — the HTTP routes (tests in
  `server/routes/companion-nodes.test.ts`).
- `src/components/devices/CompanionNodesSection.tsx` — the Devices page
  section (tests in `CompanionNodesSection.dom.test.ts`).
