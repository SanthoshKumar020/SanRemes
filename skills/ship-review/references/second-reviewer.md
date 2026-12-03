# Second reviewer

The same change, reviewed independently by a different bot or model than the first reviewer. The point is independence: two passes that agree are worth more than one pass read twice.

## Who reviews

- The second reviewer is a different bot or model from the first reviewer. A different prompt on the same model is not a second reviewer.
- Never the author bot reviewing its own work. The bot that wrote the change may answer questions about it, but it does not pass judgement on it.
- When only one bot is available, the run is a solo run: it judges its own work in writing, from another chair, and says so in the report and the final message — the same rule as `verified-build solo`. A solo run cannot reach a `pass` verdict.

## How the second pass runs

1. The second reviewer gets the change (branch, commit or diff), the repo rules (`AGENTS.md`, `DESIGN.md` for UI, `docs/verification/README.md`), and the first pass's scope — what was reviewed and what load was assumed.
2. The second reviewer does **not** see the first reviewer's findings until its own findings are written down. Reading the first pass first turns the second pass into an edit, not a review.
3. The second pass follows the same order as the first: bugs, risk, scale, untested risky logic, slow, lean. Every finding needs the same concrete case and the same re-read of the lines.
4. Each pass is recorded in the report's `reviewers` list with its model name, its pass number (1 or 2), its role (`first` or `second`), the finding ids it raised, and what it could not check (`notChecked`).

## Reconciliation

1. **Agreed findings** — both reviewers raised the same problem on the same lines. These are Must fix at the severity the reviewers agreed. If the two passes disagree on severity, the higher severity stands unless the tie-break re-read shows why it should not.
2. **Disagreed findings** — one reviewer raised it, the other did not, or the two disagree that it is a problem at all. Both reviewers re-read the exact lines together (or the second reviewer re-reads them against the first reviewer's case). If the re-read confirms it, it stands, recorded with the dissent noted. If the re-read refutes it, it is dropped, recorded with the reason it was dropped — never silently deleted.
3. **Not checked** — anything neither reviewer can confirm: code that needs a live system to judge, a claim that needs a run nobody performed, a file neither pass read. It is recorded in the report under `notChecked` and in the final message under 'Not checked:', with the reason it could not be checked. It is never silently dropped, and it never counts as a pass.

## What the second pass must not do

- Reword the first pass and call it a review.
- Clear a finding without re-reading the lines it names.
- Review only the diff. The second pass reads the callers and callees too, same as the first.
