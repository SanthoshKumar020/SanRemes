# Tiny-model tool search (relevance-trimmed tools)

When a turn's tools overflow the model's limit (128 for OpenAI-compatible
endpoints, `shared/tool-budget.ts`), the turn keeps the tools its message is
about instead of the first ones in catalog order.

## The cut

`mountChatTools` (`server/drivers/chat-mcp-tools.ts`) lays out the turn's tools
in `layout()`: the agents server keeps its whole list first, then the built-in
servers share what is left. Before this change each server's share was its
first tools in catalog order (`capToolList`, `server/tool-count-limit.ts`), so
a turn about mail could keep two database tools and no mail tool at all.

With the turn's message passed as `ChatToolMountOptions.query` (the chat
runtime passes `turn.text`), the layout ranks instead:

- each built-in server's tools are ranked against the message with the BM25
  ranker the tool directory already uses (`bm25Ranker`,
  `server/mcp-directory.ts`) — name counts double, then description, then
  schema text;
- servers are ordered agents-first, then by how many of their tools match,
  ties in mount order, and `shareToolBudget` hands out the room in that order;
- each server's kept tools are its best-matching ones first, then the rest in
  catalog order up to its share (`capRankedTools`, `server/tool-search.ts`).

## No query, no change

Without a query the layout is exactly as before: agents first, then mount
order, first-N per server. A query that matches nothing ranks nothing, so the
same fallback applies. `refit` (after a provider refuses the count) and `join`
(late servers) re-run the same layout, so they rank the same way. The
`tools/list` capping on MCP endpoints (`capToolListResult`) has no query and
is untouched.

## What this is not

Configured MCP servers that do not fit still go through the tool directory
search (`search_tools` / `describe_tool` / `call_tool`), as before — this
change only covers the built-in servers the layout trims. The agents server's
bridge mode (`SANREMES_AGENTS_TOOL_BRIDGE`, `find_tool` / `use_tool`) is
untouched, and Claude turns still use Claude Code's own ToolSearch.

There is no model call here: the ranker is deterministic and local, the same
one the directory search uses. A model-based ranker can plug into the
`ToolRanker` seam (`server/mcp-directory.ts`) later — a per-turn model call
would need a key and add latency to every overflowing turn, so it is not the
default.
