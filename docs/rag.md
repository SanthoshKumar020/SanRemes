# RAG: retrieval over the bot's own local content

Local-only, free retrieval that gives the agent relevant context from the
user's own content — memory files, structured notes, skills, and past run
journals — without an embedding model, a vector store, or any network call.
It reuses what already exists and adds only the missing layer: chunking,
lexical ranking, and context assembly inside the recall token budget.

## What already existed, and what this adds

| Piece | Status |
| --- | --- |
| Memory files (`MEMORY.md`, `memory/<topic>.md`) | Existed (`server/workspace.ts`, `docs/memory.md`) |
| Structured notes + learned skills (`memory/notes.json`) | Existed (`server/memory-notes.ts`) |
| Skills library (bundled + user `skills/`) | Existed (`server/skill-library.ts`) |
| Run journals (`<data>/run-journals/*.json`) | Existed (`server/run-journals.ts`, `docs/run-journals.md`) |
| Parsed documents (`<data>/documents/*.md`) | New: Markdown a LiteParse parse produced, saved by the three extractors while enhanced parsing is on (`server/rag-documents.ts`, `docs/document-parsing.md`) |
| Memory journal, the append-only `.ndjson` record | Existed (`server/memory-journal.ts`) — the episodic substrate; RAG reads the stores above, it does not duplicate the journal |
| Automatic recall: FTS5 keyword search over memory + conversations, rendered with numbered citations inside a token budget | Existed (`server/recall.ts`, `server/message-db.ts`) — FTS5 already orders by its own `bm25()` |
| **Adaptive chunking** | New: `server/rag-chunk.ts` |
| **BM25 + recency + importance ranking** | New: `server/rag-rank.ts` |
| **Source collection** | New: `server/rag-sources.ts` |
| **Index, search, and budget rendering** | New: `server/rag.ts` |

The one gap recall left: it returns whole-file snippets around a keyword
match, only from memory files and conversations. It never sees skills, notes,
or run journals, and it has no notion of a chunk. RAG fills exactly that.

## Chunking (`server/rag-chunk.ts`)

Adaptive per document, never fixed-size:

- Split at ATX headings; each chunk carries its heading path
  (`Clients > Acme`) so the citation names where it came from.
- A fenced code block is never split — not at a heading inside it, not at a
  sentence inside it; an over-long fence is cut only at line boundaries.
- Small pieces inside one section merge up to the target; an oversized
  section splits at paragraph, then sentence, boundaries.
- YAML frontmatter is stripped before chunking.

Constants: target 900 chars, hard cap 1,800 chars per chunk
(`RAG_CHUNK_TARGET_CHARS`, `RAG_CHUNK_MAX_CHARS`).

## Ranking (`server/rag-rank.ts`)

`score = bm25 × recency × importance`, all local:

- **BM25** (k1 1.2, b 0.75) over chunk text, tokenized the same way recall
  tokenizes (lowercased, stop words dropped). A chunk with no lexical match
  scores zero no matter how new it is.
- **Recency**: 1.0 for a fresh or undated chunk, decaying toward a 0.5 floor
  with a 30-day half-life. Undated chunks (skills) are never penalized.
- **Importance** by source kind: structured note 1.15, skill 1.1, parsed
  document 1.05, memory 1.0, run journal 0.9. A stated fact outranks a
  procedure, which outranks a parsed document, which outranks a memory
  note, which outranks a past run's record.
- Identical chunks dedupe, keeping the first.

## Sources (`server/rag-sources.ts`)

`collectRagDocuments(botId)` gathers, in order: memory files, structured
notes and learned skills, skills library, run journals, parsed documents.
Caps: 200 documents, 8,000 chars each, 20 most recent journals.

Deliberately excluded, for the same reasons recall excludes them:

- `memory/archive.md` — older or no longer true.
- `memory/log/` daily logs — the bot's diary, never loaded into a prompt.
- Thread notes (`memory/threads/`) — another conversation's notes reach a
  turn only through `session_search`, never automatically.
- Expired and superseded entries are removed with the same helpers recall
  uses (`withoutExpired`, `withoutSuperseded`).

Each reader is replaceable (`RagSourceReaders`), so tests feed documents
without touching disk.

## Context assembly (`server/rag.ts`)

- `createRagIndex(documents)` chunks the corpus; `searchRagIndex(index,
  query)` returns the top 8 ranked chunks.
- `ragPassages(botId, query)` maps hits to `RecallPassage`s: the label is
  `source — heading`, so a citation points at the note it came from.
- `buildRagContext(botId, message)` renders the block with
  `renderRecall` inside the same token budget automatic recall uses
  (`DEFAULT_RECALL_TOKEN_BUDGET`, 1,500 tokens) and the same 6,000-char cap.
  A message too short to search returns null, exactly as recall does.
- `buildRecall` takes an `extraPassages` option, so RAG chunks merge into
  the same numbered, token-budgeted block as recall's own passages instead
  of forming a second block with colliding citation numbers.

## Wiring (not applied: `server/index.ts` is ratchet-capped)

In `autoRecallPrompt` (`server/index.ts`, beside the `buildRecall` call),
add one import and one option:

```ts
import { ragPassages } from "./rag.ts";
// ...
const recalled = buildRecall({ /* …as today… */ }, {
  tokenBudget: recallTokenBudget(cfg),
  summaryText,
  extraPassages: ragPassages(bot.id, message),
});
```

`ragPassages` reads only local files and returns `[]` on any failure, so a
broken RAG source can never fail a turn — the same failure posture as the
`try/catch` already around `buildRecall` there. The log line naming notes
and conversation passages is unchanged; RAG hits arrive as `memory` passages.

## Limits

- No vector search and no semantic matching: a query that shares no words
  with a chunk finds nothing, however related the meaning. That is the
  retriever-first trade: the budget goes to the retriever and the ranking,
  not to per-chunk model calls or an embedding download on a 7.2 GB laptop.
- The index rebuilds on every call from the files on disk; there is no
  cache. The corpus is capped (200 documents), so a rebuild is milliseconds
  of string work, but a bot with a very large memory folder pays it per turn
  once wired. A fingerprint cache is the obvious next step if that shows up
  in profiles.
- Skills are global (bundled + user `skills/`), not per-bot; a bot's
  library opt-outs are not consulted yet.
- There is no `rag_search` agent tool yet: the on-demand path is
  `session_search` as before, and RAG feeds automatic recall once wired.
  A tool would need a catalog entry plus a handler in the agents bridge,
  which is a separate, larger change.
- Recency uses the file's mtime for memory files and `startedAt` for run
  journals; notes and skills carry no date and rank on BM25 × importance.
