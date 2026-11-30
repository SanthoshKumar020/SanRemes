---
name: mcp-builder
description: "Build a high-quality MCP (Model Context Protocol) server that lets a model use an external service through well-designed tools, in TypeScript with the MCP SDK. Use when the person asks to build an MCP server, expose an API as model tools, or wire a new service into SanRemes."
cost-tier: free
---

# MCP servers

Build an MCP server that lets a model use an external service through tools. A good
server is measured by how well a model can do real work with it, not by how many
endpoints it wraps. Work in four phases: research and plan, implement, review and
test, then evaluate.

## Before writing code

Learn the service first. Read its API documentation and note the endpoints, the
authentication, and the data each call returns. Then read the MCP specification
(start at `https://modelcontextprotocol.io/sitemap.xml`, then fetch the pages that
matter with a `.md` suffix) and the TypeScript SDK documentation
(`https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/main/README.md`;
the full docs index is `https://ts.sdk.modelcontextprotocol.io/v2/llms.txt`).

SanRemes's own MCP server is the house example: `scripts/mcp-server.ts` shows how
this app exposes its own tools over MCP. Read it before inventing a new shape.

## Design the tools

Prefer comprehensive API coverage over a few clever workflow tools: a model composes
basic tools well, and coverage leaves it room to do jobs you did not foresee. Add a
workflow tool only where one call genuinely replaces a fiddly sequence the model
would otherwise repeat.

- **Names:** clear, descriptive, one prefix per service (`github_create_issue`,
  `github_list_repos`), action first. A model finds a tool by its name.
- **Schemas:** Zod for inputs, with constraints and examples in the field
  descriptions. Define an `outputSchema` where the result has a stable shape, and
  return `structuredContent` alongside text so clients can use the result, not
  just read it.
- **Descriptions:** one concise summary of what the tool does, its parameters, and
  what it returns. Keep them short: a model reads every description before it
  picks a tool.
- **Results:** focused and paginated. A tool that dumps a whole collection wastes
  the model's window; return the slice it asked for and a way to fetch the next.
- **Errors:** actionable. Say what went wrong and what to try next, in the message
  itself.
- **Annotations:** mark each tool `readOnlyHint`, `destructiveHint`,
  `idempotentHint` and `openWorldHint` honestly. A write tool that claims to be
  read-only is a safety hole.

## Stack

TypeScript, with the current stable SDK (`@modelcontextprotocol/server`, v2). Do
not mix v1 (`@modelcontextprotocol/sdk`) into a v2 project: v1 imports do not
apply to v2. If the project already uses v1, say so once in a sentence or two —
v2 is the current stable release, v1 gets bug and security fixes only, and
`npx @modelcontextprotocol/codemod@latest v1-to-v2 .` migrates the project — then
continue with v1 unless the person asks to migrate.

Transport: stdio for a local server, Streamable HTTP with stateless JSON for a
remote one. SanRemes runs its own server locally, so a server built for SanRemes
is a stdio server unless the person asks for a remote one.

## Implement

Set up the project with a `package.json`, a `tsconfig.json`, and one module per
concern: an API client that owns authentication, error helpers, response
formatting, and pagination support. Then implement the tools one at a time,
async throughout, with the schemas above. No duplicated code between tools: the
shared client and helpers carry the repetition.

## Review and test

- Build it: `npm run build` must compile clean.
- Check it against its own contract: run the SDK's self-check against the built
  server, and open it in MCP Inspector (`npx @modelcontextprotocol/inspector`).
- Review for duplicated code, inconsistent errors, missing type coverage, and
  tool descriptions a stranger could not act on.

## Evaluate

After the server works, prove a model can actually use it. Write 10 evaluation
questions, each independent, read-only, complex enough to need several tool
calls, realistic, verifiable by one clear answer, and stable over time. Solve
each one yourself first with read-only calls, so you know the answer is right,
then save the questions and answers as an XML file:

```xml
<evaluation>
  <qa_pair>
    <question>What is the current status of the oldest open issue labelled "bug"?</question>
    <answer>Open, assigned to nobody, created 12 March 2026.</answer>
  </qa_pair>
</evaluation>
```

A server that passes its own evaluations is done. One that fails them needs its
tools redesigned, not its questions rewritten.

## What this skill does not do

It does not run a server for the person, and it does not connect SanRemes to a
new service by itself: building the server is the job; wiring it into SanRemes's
own MCP client is a separate step, and it needs the person's say-so before any
credential is stored. Never put a real API key, token or password into the server
code, its examples, or its tests.
