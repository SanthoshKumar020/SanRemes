#!/usr/bin/env python3
"""Run `npm run build` unpiped and report its exit code.

Contract: `python3 scripts/check-build.py` from the repo root. Prints the
exit code and exits with it. Never pipe the build through grep | head:
the pipeline's exit code would be head's, which once pushed a
CSS-Modules-broken commit.
"""

import subprocess
import sys


def main() -> int:
    result = subprocess.run(["npm", "run", "build"], check=False)
    print(f"build exit code: {result.returncode}")
    if result.returncode != 0:
        print("build failed — stop, do not push.")
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())
