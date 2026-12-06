# Triage ledger format

One row per review item, tab-separated, with a header row:

```
id	status	summary	fixed_in	note
```

- `id`: the review's item number (e.g. T7).
- `status`: `fixed`, `fix-on-branch`, or `needs-decision` — nothing else.
- `summary`: one line on what the item is.
- `fixed_in`: the version the item was fixed in, for `fixed` items.
  An item with no version is not "already fixed".
- `note`: evidence, the branch or commit, or the decision's options.

Run `scripts/triage-count.py` after every edit. Fixed plus
fix-on-branch plus needs-decision must equal the total, or the ledger
is wrong.
