#!/usr/bin/env python3
"""Append one application row to the ledger.

Contract: `python3 scripts/log-application.py <ledger.tsv> <company>
<role> <url> <status>` appends a tab-separated row
`date<TAB>company<TAB>role<TAB>url<TAB>status`. It writes only the
fields it was given — it never invents a salary, a reference number,
or any other field.
"""

import sys
from datetime import date


def main(argv: list[str]) -> int:
    if len(argv) != 6:
        print("usage: log-application.py <ledger.tsv> <company> <role> <url> <status>")
        return 2
    _, ledger, company, role, url, status = argv
    row = "\t".join([date.today().isoformat(), company, role, url, status])
    with open(ledger, "a", encoding="utf-8") as handle:
        handle.write(row + "\n")
    print(f"logged: {company} — {role} ({status})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
