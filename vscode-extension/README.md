# SanRemes for VS Code

Chat with your SanRemes bots from inside VS Code, over the local Bot API.
Version 1 is a chat panel only.

## Install

1. In VS Code: Extensions view (`Ctrl+Shift+X`) → `...` menu → **Install from VSIX…**
2. Pick the `sanremes-0.1.0.vsix` file.
3. A **SanRemes** icon appears in the Activity Bar. Open it.

No marketplace listing is needed; the `.vsix` installs directly.

## First-run setup

The extension talks to the SanRemes already running on your laptop. It does
not start the server itself.

1. **Turn on the Bot API in the desktop app.** Open your main bot's
   settings → **Bot API** card. Switch it on, mint a new key (copy it — it
   is shown once), and turn **acts-as-owner** on. Note the bot ID shown on
   the card.
2. **In VS Code**, open the SanRemes panel. It will ask for the key and the
   bot ID:
   - Key: run the **SanRemes: Set Bot API Key** command (`Ctrl+Shift+P`).
     The key is stored in VS Code's SecretStorage (on Windows, the
     Credential Manager) — never in a file, and never logged.
   - Bot ID: run **SanRemes: Set Bot ID**, or set `sanremes.botId` in
     settings.
3. If SanRemes isn't running, the panel says so. Open the desktop app, or
   run `pnpm sanremes serve` from the repo, then **SanRemes: Retry
   Connection**.

Settings:

| Setting | Default | Meaning |
|---|---|---|
| `sanremes.botApiUrl` | `http://127.0.0.1:8800` | Base URL of the Bot API on this machine |
| `sanremes.botId` | _(empty)_ | ID of the bot to chat with |

## What it does

- One SanRemes sidebar: pick a bot (via the bot ID setting), send messages,
  see replies, see when the bot is busy.
- **New chat** starts a fresh thread; the panel keeps one thread per
  session.
- If a turn stops at an approval, the panel tells you to answer it in the
  desktop app — approvals are answered there, not in VS Code.
- If the server is down, the panel says so and offers a retry instead of
  failing silently.

## What version 1 does not do

- No inline code edits, no applying diffs, no terminal control, no
  `@`-mentions of files. The Bot API is a chat interface; those need a
  second step.
- No auto-start of the server. If SanRemes isn't running, open the app or
  run `pnpm sanremes serve` yourself.
- No approval answering inside VS Code.

## Development

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # Bot API client tests against a fake HTTP server
npm run compile     # tsc to out/
npm run package     # vsce package -> sanremes-0.1.0.vsix
```

Live verification against a real isolated fixture server (fake engine):

```sh
node --experimental-strip-types scripts/verify-live.mts
```

## Credits

Icons are [Lucide](https://lucide.dev) (`lucide-static`, ISC license),
vendored under `media/icons/`. The app icon is SanRemes's own, resized from
`public/app-icon-512.png`.
