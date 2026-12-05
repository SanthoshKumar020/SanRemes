# Evidence-carrying verification report

The report is the deliverable of a ship review. It exists in two files, generated from one object, so the two can never disagree: `verify/reports/<slug>.json` (machine-readable) and `verify/reports/<slug>.md` (human-readable), both git-tracked, next to the verified-build ledger `verify/ledger.tsv`.

## Shape

The shape, validator and Markdown renderer live in `shared/verification-report.ts`:

```ts
type VerificationReport = {
  id: string;
  change: { branch?: string; commit?: string; description: string };
  reviewers: { model: string; pass: 1 | 2; role: "first" | "second"; findings: string[]; notChecked: string[] }[];
  findings: {
    id: string; file: string; lines: string; // "120" or "120-134"
    severity: "must" | "should" | "nice";
    title: string;
    evidence: { fixture: string; command: string; result: "pass" | "fail"; output: string; red?: { command: string; output: string } };
    status: "open" | "fixed" | "deferred";
    fixedBy?: string; deferReason?: string;
  }[];
  verification: { command: string; fixture: string; result: "pass" | "fail"; ranAt: string }[];
  verdict: "pass" | "fail";
  generatedAt: string;
  ledgerRefs?: string[]; // ids of verify/ledger.tsv rows this report covers
};
```

## Rendering rule

The Markdown file is rendered from the same report object as the JSON, with `renderReportMarkdown` — never written by hand. The two files always carry the same finding ids, the same evidence commands, the same verdict. A hand-edited Markdown file that disagrees with its JSON is stale: regenerate it, do not edit the JSON to match.

## Evidence

Every finding carries its evidence: the isolated fixture it was checked against, the exact command, the result, and an excerpt of the output. A finding with no evidence is recorded as "Not checked", not as a finding. Every verification run is recorded the same way: command, fixture, result, time it ran.

## The verdict rule

`pass` requires all of these, and the validator refuses anything less:

- every `must` finding is `fixed`, or `deferred` with a reason;
- every `fixed` finding has a failing run on record (`evidence.red`) and a green re-run (`evidence.result` is `pass`), plus the commit that fixed it (`fixedBy`);
- at least two reviewers, on different models;
- at least one verification run, and every verification run green.

Anything else is `fail`.

## The planted-bug rule

Borrowed from `verified-build`: a check that has never been seen failing proves nothing. A finding marked `fixed` must have its failing run on record — the check failing on the code before the fix, or on a planted bug that reproduces the finding — and then the green re-run after the fix. A green run with no failing run behind it leaves the finding `open`.

## Re-verification loop

1. Fix the finding in the code.
2. Re-run the exact checks from the finding's evidence, in an isolated fixture — never against the live app or data.
3. Update the finding: status to `fixed`, `fixedBy` to the fixing commit, evidence to the green re-run, keeping the failing run in `evidence.red`.
4. Re-run the report validator. Only when it passes does the verdict change.
5. Write both report files again from the same object. The old files are history; git has them.

A fix that is not re-run is not fixed. A verdict changed by editing the report instead of re-running the checks is a lie, and the validator exists to catch it.

## Relation to the ledger

The report complements `verify/ledger.tsv`; it does not replace it. The ledger tracks properties of the code (one row per property, with its covering hash and check command); the report tracks findings about one change (what two reviewers found, what was fixed, what the re-runs proved). A report may reference ledger rows in `ledgerRefs`, and a ledger row's property may point at a report. When the two disagree — a ledger row says `holds` while a report finding on the same code is still `open` — the report wins until the finding is re-verified, because the report is the newer evidence.
