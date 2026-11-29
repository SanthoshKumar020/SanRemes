# SanRemes for VS Code

Chat in VS Code with Groq, Google Gemini, OpenAI, Anthropic Claude,
DeepSeek, xAI Grok, Mistral or GitHub Copilot from an API key — plus 66
built-in development bots, with no desktop app at all. File context, Chat /
Plan / Build modes, diffs, checkpoints, terminal commands, permission
modes, documents and video analysis. Version 0.6.1 is Direct-only: the
desktop Bot API connection is gone, and Copilot's blanket refusal is fixed
(see the table at the bottom for what matches Claude Code and what does
not, and why).

## Install

1. In VS Code: Extensions view (`Ctrl+Shift+X`) → `...` menu → **Install from VSIX…**
2. Pick the `sanremes-0.6.1.vsix` file.
3. A **SanRemes** icon appears in the Activity Bar. Open it.

No marketplace listing is needed; the `.vsix` installs directly.

## First-run setup

The panel is chat-first: the bottom composer bar carries a **mode picker**
(Chat / Plan / Build) and a **model picker** listing every model grouped by
provider, with each provider's status (key set / needs key / signed in).
Picking a provider without a key shows its key field right in the panel —
no hunting for icons or command-palette commands.

1. **Pick a model** in the composer bar — Groq, Google Gemini, OpenAI,
   Anthropic Claude, DeepSeek, xAI Grok, Mistral, or GitHub Copilot.
   Defaults: Groq `openai/gpt-oss-120b`, Gemini `gemini-3.8-flash`, OpenAI
   `gpt-6-luna`, Claude `claude-sonnet-5`, DeepSeek `deepseek-chat`, xAI
   `grok-4.7`, Mistral `mistral-large-4`. You can also type a custom model
   ID (the command is still **SanRemes: Set Direct Model**).
2. **Get a key and paste it in the panel.** The key field tells you where:
   Groq at console.groq.com/keys (free tier available), Gemini at Google
   AI Studio (aistudio.google.com/apikey, free tier available), OpenAI at
   platform.openai.com/api-keys (paid), Claude at
   console.anthropic.com/settings/keys (paid), DeepSeek at
   platform.deepseek.com/api_keys (very cheap), xAI Grok at console.x.ai
   (paid), Mistral at console.mistral.ai/api-keys (paid). GitHub Copilot
   needs no key — install the GitHub Copilot Chat extension and sign in
   with GitHub instead (**SanRemes: Install GitHub Copilot Chat** does the
   install). Keys live in VS Code's SecretStorage (on Windows, the
   Credential Manager) — never in a file, and never logged. The panel shows
   at most the last 4 characters.
3. **Test it** with **SanRemes: Test Direct Connection** — it sends a tiny
   probe and says plainly whether the key works, is wrong, or is rate
   limited.
4. **Pick a mode** in the composer bar. Chat answers only and never
   changes anything; Plan proposes a step-by-step plan and changes nothing
   until you approve with **Implement this plan**; Build builds directly,
   with edits and commands gated by the permission mode (Ask / Always
   allow / Full control). Switching mode or provider starts a fresh
   session, so a plan never resumes as a build.
5. Copilot mode needs **VS Code 1.90 or newer** (it uses the Language Model
   API). On older VS Code, Copilot mode says so instead of crashing — use
   a key provider there. If Copilot refuses a request, the panel says so
   plainly as an error instead of showing the refusal as an answer; run
   **SanRemes: Test Direct Connection** to tell a refused request from a
   sign-in or allowance problem.

Settings:

| Setting | Default | Meaning |
|---|---|---|
| `sanremes.attachOpenFile` | `true` | Include the open file's path with each message |
| `sanremes.attachSelection` | `true` | Include the selected text with each message |

## What it does

- **Chat sidebar.** Send messages, see replies, see when the provider is busy.
  Key providers answer whole; Copilot streams and the panel collects the
  fragments into one reply.
- **Development bots.** The **Dev bots** button in the panel header (or
  **SanRemes: Chat with a Development Bot**, or the **Dev bots** tab in
  the Hub, with search) picks one of 66 development bots built into the
  extension — Data Engineer, Review, Uptime… — and chats with it. The
  bot's instructions become the system prompt for that chat, so it
  answers as that specialist. The bots are bundled in the extension: no
  desktop app, no key, no connection needed to browse or pick one. The
  header button shows which bot is armed, and starting a new chat or
  picking a built-in template clears it.
- **File context.** Type `@path`, `@path:12` or `@path:12-20` and the file
  (or line range) goes to the provider with your message. The paperclip button
  picks a file to mention. The open file's path and any selection are
  attached automatically (turn off with the settings above). The bug
  button attaches the Problems panel diagnostics for your next message.
- **Plan mode.** The clipboard button or `/plan` puts the provider in plan
  mode: it writes a step-by-step plan and changes nothing. An
  **Implement this plan** button under the plan sends it to build.
- **Diffs.** After a turn, the panel lists the files that changed, with
  **Diff** (VS Code's native diff viewer, before vs after) and **Undo**
  per file.
- **Checkpoints.** Every turn that changes files saves a checkpoint of
  the before-state. **Rewind this turn** restores every file as it was
  before that turn. Binary and oversize files are never restored — their
  before-state is not kept, and the panel says so instead of guessing.
- **Terminal.** When the provider puts a command in a ` ```shell ` block, a
  **Run** button under the reply runs it in a terminal named SanRemes
  (PowerShell on Windows, bash elsewhere) and shows the output and exit
  code in the panel, with a **Send output to bot** button. In Ask mode
  nothing runs without your click; Always allow and Full control change
  that (see Permission modes below).
- **Permission modes.** The shield button in the header (or `/mode`, or
  the **SanRemes: Set Permission Mode** command) picks what the panel may
  do without asking, per workspace — Ask (default: every edit and command
  asks first), Always allow (edits apply automatically inside the
  workspace; shell commands still ask), Full control (edits and commands
  run without asking, with a warning strip at the top of the panel).
  Dangerous commands — recursive deletes, disk formats, `git push
  --force` / `reset --hard`, `DROP TABLE` — still ask in every mode.
  Everything auto-applied is logged in the panel and covered by the turn
  checkpoint, so it stays undoable. The mode is also told to the provider in
  each message, so it knows what you will auto-approve.
- **Documents.** The file-text button (or `/doc`, or **SanRemes: Make a
  Document from This Chat**) turns the chat into a PDF or a Word document.
  **SanRemes: Convert a Document** turns a `.docx` into a `.pdf` or a
  `.pdf` into a `.docx`. **SanRemes: Edit a Document** opens a `.docx` or
  `.pdf` as editable text; save it back as `.docx` or `.pdf` from the
  notice in the panel. The provider can also write a document as a
  Markdown file through an edit block, or as plain text you turn into a
  PDF or Word document with `/doc` — the panel offers an **Open** button
  for `.pdf`, `.docx` and `.pptx` files the provider mentions (PDFs open
  in VS Code; Word and PowerPoint files open in your file manager, since
  VS Code has no built-in editor for them). The words always survive a
  conversion or an edit; the original layout, fonts and images do not.
  Legacy `.doc` (binary Word) cannot be converted here — save it as
  `.docx` in Word first.
- **Video analysis.** The video button (or **SanRemes: Analyse a Video**)
  picks a video (`.mp4`, `.webm`, `.mov`). The panel copies it into
  `<workspace>/sanremes-videos/`, reads its length and size, extracts up
  to 4 keyframes (needs ffmpeg installed — without it you still get the
  file and the brief, just no frames), shows the frames in the panel, and
  asks the provider to analyse it, write a document from it, and turn any
  how-to steps into code edits through the normal edit flow. Honest
  limit: the provider cannot see the frames and there is no transcript —
  it receives text only, and no transcription runs in a turn — so what
  the provider writes comes from the file's name, length, keyframe times
  and what you tell it, not from watching the video. See the table below.
- **Slash commands.** `/new`, `/plan`, `/clear`, `/history`, `/model`,
  `/usage`, `/retry`, `/mode`, `/doc`, `/help`. Unknown commands get the help list.
- **Edit proposals.** When the provider cannot reach a file itself, it can
  reply with the file's complete new contents in a
  ` ```edit:relative/path ` block. An **Apply** button under the reply
  writes it, opens the diff, and keeps an undo checkpoint.
- **Sessions.** Chats persist across reloads; the history button reopens
  an earlier chat. The panel resumes your latest chat on open. Chats are
  kept per provider, so switching providers never resumes the other chat.

## What it does not do

- No in-extension approval answering: there is no server behind the
  extension to approve anything with.
- No subagent map, no MCP/plugin UI, no git worktrees, no background
  tasks view. The extension chats with providers directly and has no
  agent behind it.
- No true video understanding: the provider cannot watch a video or hear
  its audio. Video analysis gives it the file, its length/size and up to 4
  keyframes you can see; a transcript and a watchable upload do not exist
  here.
- No faithful document conversion: conversions and edits carry the words
  over, not the layout, fonts or images. A PDF is never edited in place —
  it is rebuilt from the edited text. Legacy `.doc` is refused.

## Claude Code parity

Researched from the official docs at
<https://code.claude.com/docs/en/vs-code> (read 2026-11-28).

| Claude Code feature | SanRemes status | Why / where it differs |
|---|---|---|
| Chat sidebar | Done | Same shape: sidebar panel, threads, busy state. |
| Streaming replies | Done, partial | Copilot streams and the panel collects the fragments into one reply with a progress line; the key providers answer whole. |
| Agentic coding loop | Done, panel-side | The provider proposes edits and commands as ` ```edit:path ` / ` ```shell ` blocks; the panel applies them behind the permission-mode gates, with diffs, checkpoints and undo. There is no agent with its own file/shell tools behind the panel. |
| File context (@-mentions) | Done | `@path`, `@path:12`, `@path:12-20`; open file path and selection auto-attached; Problems diagnostics on demand. Contents are capped (4,000 chars per file, 12,000 total) to stay under the 20,000-char message limit. |
| Inline edits + diff view | Done | Edit blocks apply through the panel and diff in VS Code's native viewer. |
| Terminal integration | Done, different surface | Claude Code runs commands in its own terminal and shows output inline. Here a Run button executes the provider's ` ```shell ` block in a visible SanRemes terminal and the output lands in the panel. In Ask mode commands run only on your click; Always allow and Full control auto-run them (destructive commands still ask in every mode). |
| Checkpoints / undo | Done, client-side | The panel snapshots the workspace before each turn and restores the before-state per file or per turn. Claude Code's checkpoints live in the agent; these live in the extension (globalState, last 8 per thread). Binary/oversize files are not restorable. |
| Plan mode | Done, client-side | A toggle that instructs the provider to plan and change nothing, then an Implement button. Claude Code's plan mode is a permission mode in the agent; this one is a prompt-level mode in the panel. |
| Model selection | Done | One dropdown grouped by provider (Groq, Gemini, OpenAI, Claude, DeepSeek, Grok, Mistral fixed lists + custom ID; Copilot lists the models VS Code sees). |
| Approvals / permissions | Done, panel-side | Ask / Always allow / Full control gate the panel's own Apply/Run paths, with a destructive-command deny list that still asks in every mode and a warning strip in Full control. There is no server-side approval to answer — nothing here waits on another app. |
| Slash commands | Done, subset | `/new /plan /clear /history /model /usage /retry /mode /doc /help`. Claude Code has more (`/compact`, `/tasks`, `/mcp`, …) that need a server or agent behind the panel, which this extension does not have. |
| Permission modes | Done, panel-side | Ask / Always allow / Full control mirror Claude Code's `default` / `acceptEdits` / `bypassPermissions`, including the deny list and the Full-control warning. Claude Code's modes also gate the agent's own file/shell tools; here the panel mode gates the panel's Apply/Run paths, and the mode is told to the provider in the message footer. |
| Documents | Done, local | The panel makes PDFs/DOCXs from the chat, converts DOCX↔PDF and edits documents as text (words survive, layout does not). The provider writes a document as a Markdown file through an edit block. Claude Code has no built-in document generation; this is a SanRemes extra, not parity. |
| Video analysis | Partial, honest subset | The panel copies a video in, reads its length/size and keyframes (ffmpeg), shows the frames, and briefs the provider — which writes a document and turns how-to steps into edits. The provider cannot see the frames and there is no transcript. A full "watch this tutorial and do it" flow needs a watchable upload plus a transcription tool, neither of which exists here. |
| Session history | Done, client-side | Threads persist in globalState and reopen from the history button. |
| Status / usage display | Done, partial | Connection state, provider/model and a token meter are shown; `/usage` shows the thread. Calls are billed by the provider on your own API key — the panel shows no billing. |
| Agent map / subagents | Not possible | The extension chats with providers directly and has no agent or server behind it. |
| Diagnostics sharing | Done | Problems panel diagnostics attach as context; the provider cannot query them live the way Claude Code's `ide` MCP server can. |
| MCP / plugins | Not possible | The extension has no MCP/plugin UI. |
| How it works under the hood | Different by design | Claude Code's extension bundles its own CLI copy and runs a local `ide` MCP server the CLI connects to — the CLI is the agent, the extension is the panel. SanRemes's extension talks directly to each provider's API from VS Code (chat completions, Gemini, Claude Messages, `vscode.lm` for Copilot); keys live in SecretStorage. There is no desktop app and no server behind it. |

## Development

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # client tests against a fake HTTP server + temp dirs
npm run compile     # tsc to out/
npm run package     # vsce package -> sanremes-0.6.1.vsix
```

Live verification against the compiled modules on real files on disk:

```sh
npm run compile
node --experimental-strip-types scripts/verify-live.mts
```

VS Code itself cannot be launched on this Linux VM, so the panel UI is
verified by packaging + tests, not by clicking through it. The diff,
checkpoint and terminal flows are verified by unit tests and by live
checks against real files on disk; the end-to-end "provider edits a file"
flow cannot run here because it needs a live provider call and a live VS
Code UI, end-to-end video understanding cannot be verified here either,
and no live VS Code UI test happened.

## Credits

Icons are [Lucide](https://lucide.dev) (`lucide-static`, ISC license),
vendored under `media/icons/`. The app icon is SanRemes's own, resized from
`public/app-icon-512.png`.
