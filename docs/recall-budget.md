# Token-budgeted recall with citations

Before every turn, the bot recalls from its own memory files and earlier
conversations — but only what fits a token budget, best match first, and the
model is told to cite the passages it uses.

## The pack

`autoRecallPrompt` (server/index.ts) builds the turn's memory pack: the
thread summary plus the recalled passages. The pack fits
`memory.recallTokenBudget` estimated tokens (default **1,500**, about the old
6,000-character cap; configurable 200–8,000 in `config.json` under `memory`).
The thread summary's tokens are reserved first, so the whole pack — summary
plus passages — fits the budget.

## Selection

`buildRecall` (server/recall.ts) scores every candidate passage by how many
of the message's terms it actually contains, and takes the best-scoring ones
that fit the budget:

- passages the message names by topic come first, as before;
- the rest are ranked by matched-term count, ties in search order;
- a passage that does not fit is skipped, and a shorter later one may still fit;
- at most 8 passages, and the old 6,000-character cap stays as a backstop.

Token counts use the local estimator (`server/token-estimate/estimate.ts`) —
no network call, no model. Figures are estimates; the provider's count can
differ a little.

## Citations

The recalled block numbers its passages `[1]`, `[2]`, … with the source file
or chat and the date, and tells the model: "When you use a passage, cite its
number like [1]." `buildRecall` returns the list it handed over
(`citations: [{ n, label, source }]`) and the estimated tokens spent, and the
server logs both on the auto-recall line. The numbers in the answer are the
model's own — nothing here parses the reply or checks the citations against
the passages; that check is a separate job.

## Deliberately not this

- Swappable recall engines. The three passage sources (memory files, named
  topics, conversations) are the engine set; a source registry is a separate
  design. The pattern comes from OpenHuman's Memory v2 (GPL-3.0, ideas only —
  no OpenHuman code is in this repo).
- SIM memory is not recalled per turn: it belongs to the evaluator-optimizer
  (`server/agent-patterns/`), not to the turn's context.
- Temporary threads never recall (`skipMemoryForThread`), and recall still
  rides in front of the message, never in the system prompt.
