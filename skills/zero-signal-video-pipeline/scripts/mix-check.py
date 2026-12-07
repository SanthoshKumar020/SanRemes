#!/usr/bin/env python3
"""Check ffmpeg loudnorm numbers against the Zero Signal mix spec.

Contract: `python3 scripts/mix-check.py <loudnorm.json>
<dialogue|music>` where the JSON is ffmpeg's loudnorm output
(`-af loudnorm=print_format=json`, the `input_i`, `input_tp`,
`input_lra` fields). Prints PASS/FAIL per check and exits 0 only when
every check passes.

Spec: dialogue integrated −16 to −14 LUFS, true peak ≤ −1 dBTP;
music bed integrated −23 LUFS (±1), true peak ≤ −1 dBTP.
"""

import json
import sys

SPEC = {
    "dialogue": {"i": (-16.0, -14.0), "tp": -1.0},
    "music": {"i": (-24.0, -22.0), "tp": -1.0},
}


def main(argv: list[str]) -> int:
    if len(argv) != 3 or argv[2] not in SPEC:
        print("usage: mix-check.py <loudnorm.json> <dialogue|music>")
        return 2
    with open(argv[1], encoding="utf-8") as handle:
        measured = json.load(handle)
    spec = SPEC[argv[2]]
    ok = True
    try:
        integrated = float(measured["input_i"])
        peak = float(measured["input_tp"])
    except (KeyError, TypeError, ValueError):
        print("loudnorm JSON needs input_i and input_tp fields")
        return 2
    low, high = spec["i"]
    passed = low <= integrated <= high
    ok = ok and passed
    print(f"[{'x' if passed else ' '}] integrated {integrated} LUFS (want {low} to {high})")
    passed = peak <= spec["tp"]
    ok = ok and passed
    print(f"[{'x' if passed else ' '}] true peak {peak} dBTP (want <= {spec['tp']})")
    print("PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
