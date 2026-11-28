# Wiring the agency bot templates

These templates are not live yet. They become ready bots with two lines in
`src/lib/ready-bots.ts`:

```ts
import { AGENCY_READY_BOTS } from "./agency-bots/index.ts";
```

and in the `READY_BOTS` array literal:

```ts
export const READY_BOTS: ReadyBot[] = [
  ...AGENCY_READY_BOTS,
  // existing entries follow
];
```

Spread them first so the built-in bots keep their existing order and ids.
No other file needs to change: `readyBotTemplate`, `readyBotCopy`, and
`matchesReadyBot` already work from the `ReadyBot` shape, and the gallery
reads `READY_BOTS` directly.

Notes for the person making the edit:

- Every template id starts with `agency-`, so none collides with a built-in id.
- Two templates are checkers (`agency-code-reviewer` and
  `agency-ai-generated-code-auditor`); they start on another provider's AI
  when one is ready, like the built-in Checker.
- `agency-code-reviewer` and `agency-ai-generated-code-auditor` name each
  other as partners.
- The manifest in `index.ts` records each template's upstream division,
  Lucide icon name, and brand colour from the agency-agents `divisions.json`,
  plus the source file it was adapted from. The four personal templates come
  from the upstream `specialized` division.
