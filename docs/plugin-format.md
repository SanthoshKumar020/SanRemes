# The plugin format

A SanRemes bot or department travels as a **plugin folder**: a template folder
plus two files that let another agent or IDE install and drive it. See
[Sharing a bot or a department](team-sharing.md) for the template itself.

```
<name>/
  bot.md or team.md          the bots, their instructions, group chats, the Chief, routines and apps by name
  skills/<name>/SKILL.md     every skill, as standard Agent Skills
  skills/<name>/<path>       the scripts and other text files beside a skill
  avatars/<key>.webp         pictures, at most 64 KB each
  plugin.json                the manifest: name, description, the MCP tools it needs, its skills
  mcp.json                   the client config for driving it over SanRemes-as-MCP-server
```

## plugin.json

```json
{
  "format": "sanremes.plugin",
  "version": 1,
  "name": "Helper",
  "description": "Answers questions.",
  "tools": ["list_bots", "send_bot_message"],
  "skills": ["triage"]
}
```

`tools` is the MCP tools the plugin needs an external client to use; omit it
and the client sees the server's default surface. `skills` must name skills
the folder actually holds, or the import is refused. The manifest annotates
only: `bot.md` / `team.md` stays the gate, and the import still refuses a
folder whose manifest is missing, whose JSON is invalid, or whose skills do
not match. Never in a plugin: chats, memory, keys, passwords, tokens,
connection addresses, models, approval levels, folders or computers.

## mcp.json

The client config for the plugin, written when the folder is exported:

```json
{
  "mcpServers": {
    "helper": {
      "command": "sanremes",
      "args": ["mcp"],
      "env": { "SANREMES_MCP_TOOLS": "list_bots,send_bot_message" }
    }
  }
}
```

The manifest's `tools` become the server's include filter
([Narrowing the tools](mcp-server.md#narrowing-the-tools)), so the client
sees only what the plugin asked for. With no `tools` in the manifest there is
no `env` block. This file is for the other client; SanRemes never reads it
back.

## Export and import

Exported from **Share → Share as template** (or **Publish to community**),
the folder carries `plugin.json` and `mcp.json` automatically. Imported the
same way as any template: **+** → **Import…**, paste a GitHub link or choose
the folder. A folder with a `plugin.json` is read through the same gate as
any template folder.

Not yet built: a `sanremes://import` deep link that opens the import flow
straight from a link. That is the remaining piece for one-click installs.
