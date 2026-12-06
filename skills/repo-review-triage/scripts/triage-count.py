#!/usr/bin/env python3
"""Count triage-ledger rows by status and check the arithmetic.

Contract: `python3 scripts/triage-count.py <ledger.tsv>` where the
ledger is tab-separated with a header row including a `status` column
(values: fixed, fix-on-branch, needs-decision). Prints the counts and
exits 0 when fixed + fix-on-branch + needs-decision equals the total
rows, 1 otherwise — a mismatch means the ledger is wrong, not the
review.
"""

import csv
import sys
from collections import Counter


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: triage-count.py <ledger.tsv>")
        return 2
    with open(argv[1], encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter="\t"))
    if "status" not in (rows[0].keys() if rows else []):
        print("ledger needs a header row with a status column")
        return 2
    counts = Counter(row["status"].strip() for row in rows)
    total = len(rows)
    fixed = counts.get("fixed", 0)
    branch = counts.get("fix-on-branch", 0)
    decisions = counts.get("needs-decision", 0)
    unknown = total - fixed - branch - decisions
    print(f"total: {total}")
    print(f"fixed: {fixed}")
    print(f"fix-on-branch: {branch}")
    print(f"needs-decision: {decisions}")
    if unknown:
        print(f"unknown status: {unknown}")
    accounted = fixed + branch + decisions
    if accounted != total or unknown:
        print(f"NOT BALANCED: {accounted} of {total} rows accounted for")
        return 1
    print("BALANCED")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
