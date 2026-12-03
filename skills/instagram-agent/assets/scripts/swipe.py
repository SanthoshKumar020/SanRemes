#!/usr/bin/env python3
"""Rank captured reels by outlier multiple and name the hook formula.

Usage:
    python3 swipe.py captured.tsv --out ~/workspace/instagram/swipe.md

Input is a tab-separated file with a header row:

    account  followers  median  views  hook

Raw views are not evidence. An account with two million followers doing
400,000 views had a quiet Tuesday. An account with four thousand followers
doing 400,000 views found something. So everything ranks on the outlier
multiple: views divided by that account's own recent median. Above 3x is a
signal. Below 1.5x is that account's normal day.

Hook formulas come from ../hooks.json: each formula's keywords name a hook
found in the wild. A hook no keyword matches is unclassified, which is
correct: a lot of short-form is podcast clips with no hook formula at all.
"""

import argparse
import json
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOOKS = HERE.parent / "hooks.json"


def load_hooks():
    with open(HOOKS, encoding="utf-8") as f:
        data = json.load(f)
    return data["hooks"], data.get("classify_order", [])


def classify(hook, hooks, order):
    low = hook.lower()
    by_id = {h["id"]: h for h in hooks}
    for hid in order:
        h = by_id.get(hid)
        if not h:
            continue
        if any(kw.lower() in low for kw in h.get("keywords", [])):
            return h
    return None


def main():
    ap = argparse.ArgumentParser(description="Rank captured reels.")
    ap.add_argument("file", help="tab-separated captures file")
    ap.add_argument("--out", help="write the swipe file here")
    args = ap.parse_args()
    hooks, order = load_hooks()
    rows = []
    with open(args.file, encoding="utf-8") as f:
        header = f.readline().rstrip("\n").split("\t")
        idx = {name: i for i, name in enumerate(header)}
        for required in ("account", "followers", "median", "views", "hook"):
            if required not in idx:
                print(f"Missing column: {required}. The file needs account, "
                      "followers, median, views and hook columns.",
                      file=sys.stderr)
                sys.exit(1)
        for line in f:
            if not line.strip():
                continue
            cols = line.rstrip("\n").split("\t")
            try:
                median = float(cols[idx["median"]])
                views = float(cols[idx["views"]])
                followers = float(cols[idx["followers"]])
            except (ValueError, IndexError):
                continue
            if median <= 0:
                continue
            hook = cols[idx["hook"]]
            account = cols[idx["account"]]
            rows.append({
                "account": account, "followers": followers, "median": median,
                "views": views, "multiple": views / median, "hook": hook,
            })
    if not rows:
        print("No usable rows. The file needs account, followers, median, "
              "views and hook columns.", file=sys.stderr)
        sys.exit(1)
    rows.sort(key=lambda r: r["multiple"], reverse=True)
    for row in rows:
        h = classify(row["hook"], hooks, order)
        row["formula"] = h
        row["formula_id"] = h["id"] if h else None
        row["formula_name"] = h["name"] if h else "unclassified"
    out = []
    out.append(f"SWIPE  ·  {len(rows)} reels  ·  "
               f"{len({r['account'] for r in rows})} accounts  ·  "
               "baseline: account median")
    out.append("")
    out.append("OUTLIERS (above 3x)")
    outliers = [r for r in rows if r["multiple"] >= 3.0]
    if not outliers:
        out.append("  (none - the highest multiple is "
                   f"{rows[0]['multiple']:.1f}x)")
    for r in outliers:
        out.append(f"  {r['multiple']:6.1f}x  hook  #{r['formula_id'] or '-':<3} "
                   f"{r['formula_name']:<22} {r['account']:<14} "
                   f"{int(r['views']):,}  (median {int(r['median']):,})")
        out.append(f"         \"{r['hook'][:90]}\"")
    out.append("")
    third = max(1, len(rows) // 3)
    top, bottom = rows[:third], rows[-third:]
    out.append("WHAT IS OVER-INDEXING")
    from collections import Counter
    top_counts = Counter(r["formula_id"] for r in top if r["formula_id"])
    bottom_counts = Counter(r["formula_id"] for r in bottom if r["formula_id"])
    for fid, count in top_counts.most_common():
        name = next(h["name"] for h in hooks if h["id"] == fid)
        out.append(f"  #{fid} {name}   x{count} in the top third, "
                   f"x{bottom_counts.get(fid, 0)} in the bottom")
    top_len = statistics.median([len(r["hook"].split()) for r in top])
    bottom_len = statistics.median([len(r["hook"].split()) for r in bottom])
    out.append(f"  median hook length    {top_len:.0f} words up top, "
               f"{bottom_len:.0f} at the bottom")
    out.append("")
    unclassified = [r for r in rows if r["formula_id"] is None]
    out.append(f"UNCLASSIFIED ({len(unclassified)})")
    if unclassified:
        out.append("  Read these by hand. Either noise, or a formula that is "
                   "not in hooks.json yet.")
        for r in unclassified[:6]:
            out.append(f"  - {r['account']}: \"{r['hook'][:80]}\"")
    text = "\n".join(out) + "\n"
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(text)
    print(text)


if __name__ == "__main__":
    main()
