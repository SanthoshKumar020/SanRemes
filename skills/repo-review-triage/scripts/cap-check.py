#!/usr/bin/env python3
"""Assert a file stays at or under its line cap.

Contract: `python3 scripts/cap-check.py [path] [cap]` — defaults to
`server/index.ts` and 14888, the ratchet cap. Prints the line count
and exits 0 when the file is at or under the cap, 1 when it is over.
A file over its cap blocks the commit that touches it.
"""

import sys


def count_lines(path: str) -> int:
    with open(path, encoding="utf-8", errors="replace") as handle:
        return sum(1 for _ in handle)


def main(argv: list[str]) -> int:
    path = argv[1] if len(argv) > 1 else "server/index.ts"
    try:
        cap = int(argv[2]) if len(argv) > 2 else 14888
    except ValueError:
        print("cap must be a number")
        return 2
    try:
        lines = count_lines(path)
    except OSError as error:
        print(f"could not read {path}: {error}")
        return 2
    print(f"{path}: {lines} lines (cap {cap})")
    if lines > cap:
        print(f"OVER CAP by {lines - cap} lines")
        return 1
    print("within cap")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
