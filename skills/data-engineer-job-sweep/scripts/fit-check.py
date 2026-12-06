#!/usr/bin/env python3
"""Fit-check one Data Engineer role against the candidate profile.

Contract: `python3 scripts/fit-check.py <role-file> <profile.json>`
prints FIT or NO FIT plus one reason per line, and exits 0 for FIT,
1 for NO FIT. The role file is the posting's plain text; the profile
is the private candidate profile as JSON:

    {"years": 2.3, "cities": ["Chennai", "Bengaluru"],
     "min_band": 0, "max_band": 5, "track": "Data Engineer",
     "hands_on": ["Databricks", "PySpark", "SQL"]}

Rules (see references/fit-rules.md): the track must be Data Engineer;
the city must be in the profile's cities; a stated minimum experience
above the profile's max band is out; a minimum inside the band, or no
minimum stated, is in. A skill gap alone never fails the check — the
agent decides that with the user.
"""

import json
import re
import sys


def stated_min_years(text: str) -> float | None:
    matches = re.findall(
        r"(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*\d+(?:\.\d+)?\s*(?:years?|yrs?)", text, re.I
    )
    if matches:
        return float(matches[0])
    single = re.search(r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)", text, re.I)
    return float(single.group(1)) if single else None


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print("usage: fit-check.py <role-file> <profile.json>")
        return 2
    with open(argv[1], encoding="utf-8") as handle:
        text = handle.read()
    with open(argv[2], encoding="utf-8") as handle:
        profile = json.load(handle)
    reasons: list[str] = []
    lowered = text.lower()
    if "data engineer" not in lowered:
        reasons.append("track is not Data Engineer")
    cities = [city.lower() for city in profile.get("cities", [])]
    if cities and not any(city in lowered for city in cities):
        reasons.append("city is not in the profile's cities")
    minimum = stated_min_years(text)
    max_band = float(profile.get("max_band", 5))
    if minimum is not None and minimum > max_band:
        reasons.append(f"minimum {minimum} years is above the {max_band}-year band")
    if reasons:
        print("NO FIT")
        for reason in reasons:
            print(f"- {reason}")
        return 1
    print("FIT")
    if minimum is not None:
        print(f"- minimum {minimum} years is inside the band")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
