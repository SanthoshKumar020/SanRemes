# SanRemes for Visual Studio

Chat with your SanRemes bots from inside Visual Studio 2022. This is a
separate extension from the VS Code one (`../vscode-extension/`) — Visual
Studio and VS Code have completely different extension systems.

## What it does

A **SanRemes** tool window (View > Other Windows > SanRemes) that talks to
the SanRemes desktop app on your laptop over its local Bot API
(`http://127.0.0.1:8800`, `POST /hooks/api/bots/<botId>/messages`,
Bearer `bak_…` key, thread poll model, no streaming, no model field).

- Chat with any bot, with file context from the open solution: the open
  file, the current selection, Error List problems, and `@path` /
  `@path:12-20` mentions.
- Apply-edits with a diff view (`Tools.DiffFiles`), checkpoints and undo.
- Run commands in a visible SanRemes output window pane (cmd.exe).
- Permission modes: Ask / Always allow / Full control. The destructive
  command deny list (recursive deletes, disk formats, `git push --force` /
  `reset --hard`, `DROP TABLE`, shell-profile redirects…) always asks,
  in every mode.
- Documents: `/doc` makes a PDF or Word document from the chat; Convert
  turns a PDF into a Word document or the other way round; edit-as-text
  extracts a document to a text file you edit and regenerate from. Legacy
  `.doc` files are refused — open them in Word and save as `.docx` first.
- Video: pick an `.mp4` / `.webm` / `.mov`, take keyframes with ffmpeg,
  and brief the bot. The bot cannot watch the video or hear its audio, and
  there is no transcript — the brief says so.
- Slash commands: `/new /plan /clear /history /model /mode /doc /usage
  /retry /help` (same set as the VS Code extension).
- Sessions: past threads are kept in
  `%LOCALAPPDATA%\SanRemes\visual-studio-settings.json` and reopened with
  `/history <number>`.
- The Bot API key lives in **Windows Credential Manager** only
  (`SanRemes:bot-api-key:<botId>`). It is never written to a file or a log.

## Install (on the Windows laptop)

1. Install Visual Studio 2022 Community (free). It is heavy on a 7 GB
   machine but runs; install only the ".NET desktop development" workload.
2. Install the SanRemes desktop app and make sure it is running.
   In the desktop app, open your bot's settings > Bot API card, turn the
   Bot API **on**, mint a key, and turn **acts-as-owner on** if you want
   the bot to edit files and run commands (a fenced key can only answer).
3. Double-click `SanRemes.VisualStudio.vsix`, or in Visual Studio go to
   Extensions > Manage Extensions > Install from file and pick the .vsix.
   Restart Visual Studio when asked.
4. Open View > Other Windows > SanRemes.
5. Enter the bot ID and paste the `bak_…` key, click Save, then Connect.
   The status line says "Connected to SanRemes." when it works.

## Build (on this Linux VM)

```sh
./scripts/build.sh
```

That builds the solution with the .NET 8 SDK, runs the tests, and
hand-packages `SanRemes.VisualStudio.vsix` with
`scripts/package-vsix.py`. The VS SDK packaging targets
(`GeneratePkgDef` / `CreateVsixContainer`) cannot run on Linux — they
fail with MSB4801 (CodeTaskFactory is not supported on .NET Core
MSBuild) — so the VSIX is zipped by hand: manifest validation,
`extension.vsixmanifest`, `[Content_Types].xml`, the two SanRemes
assemblies, third-party libraries, the `.pkgdef`, the icon and the
license. Visual Studio itself cannot run here, so the tool window has
never been opened — the user is the first to open it in VS 2022.

## Publish to the Marketplace

The publisher is `santhoshkumar020` (same publisher as the VS Code
extension). Visual Studio extensions live in the **Visual Studio**
category of the same Marketplace — upload the `.vsix` from
https://marketplace.visualstudio.com/manage (the "..." menu on the
existing SanRemes row updates a listing; "+ New extension" is only for
a first upload). There is no `vsce`-style CLI for Visual Studio
extensions; the website upload is the route.

## Gaps vs the VS Code extension

- No streaming replies: the Bot API answers only when the bot settles,
  so the panel waits and shows "Working…".
- No model picker: the Bot API has no model field; `/model` shows the
  bot and says so. Switch bots instead.
- No approvals in the panel: the Bot API has no approval-answering
  route. Approvals are answered in the desktop app.
- No menu command: there is no `.vsct` file (VSCT.exe is Windows-only),
  so the window opens from View > Other Windows, not from a menu item.
- No inline diff editor: diffs open in Visual Studio's built-in
  `Tools.DiffFiles` view from temp files.
- No keyframe preview in the panel: frames are saved under
  `<solution>/sanremes-videos/` and listed in the brief; the bot does
  not see the images.
- Terminal is the Output window, not an integrated terminal pane:
  Visual Studio has no public API for its terminal; commands run under
  `cmd.exe` with output streamed to the SanRemes output pane.
- No live UI test on this VM: build, tests, manifest validation and
  package inspection only. First real open is on the user's laptop.
