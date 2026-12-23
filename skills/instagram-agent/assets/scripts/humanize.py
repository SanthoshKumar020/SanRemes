#!/usr/bin/env python3
"""Strip the machine fingerprint out of a draft, then score what is left.

Usage:
    python3 humanize.py draft.txt --report      # clean it, show every change
    python3 humanize.py draft.txt -o clean.txt  # write the cleaned text
    python3 detect.py draft.txt                 # score it, five checks
    python3 detect.py before.txt after.txt      # prove the delta

Three cleaning passes, all local, nothing uploaded:
1. Invisible characters - zero-width spaces and joiners, word joiners, soft
   hyphens, byte-order marks, Unicode tag characters, invisible separators,
   non-breaking and narrow spaces. A keyboard does not produce these.
2. Typography - em dash to comma, en dash to hyphen, curly quotes to
   straight, ellipsis to three dots, bullet character to hyphen.
3. The slop lexicon in slop.json - stock words and phrases swapped for plain
   English, with capitalisation preserved and URLs left untouched.

Structural tells (rule-of-three triads, "it's not just X, it's Y", video
preambles, emoji bullets, hashtag walls, reflex bait) are flagged, not
rewritten: changing the shape of a sentence needs judgement. That part is the
agent's job, then detect.py is re-run.
"""

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
LEXICON = HERE.parent / "slop.json"

URL_RE = re.compile(r"https?://\S+|www\.\S+")

# Unicode format characters (category Cf) plus the tag range: all deleted.
# No-break and narrow spaces become plain spaces instead.
DELETE_CATEGORIES = {"Cf"}
SPACE_CHARS = {"\u00a0", "\u2009", "\u202f", "\u2007", "\u2028", "\u2029",
               "\u2000", "\u2001", "\u2002", "\u2003", "\u2004", "\u2005",
               "\u2006", "\u2008", "\u200a", "\u205f", "\u3000"}


def load_lexicon():
    with open(LEXICON, encoding="utf-8") as f:
        return json.load(f)


def clean_invisible(text, report):
    out = []
    removed = 0
    for ch in text:
        if unicodedata.category(ch) in DELETE_CATEGORIES or "\ue0000" <= ch <= "\ue007f":
            removed += 1
            continue
        if ch in SPACE_CHARS:
            removed += 1
            out.append(" ")
            continue
        out.append(ch)
    if removed:
        report.append(f"invisible characters: removed {removed}")
    return "".join(out)


def clean_typography(text, report):
    subs = {"—": ", ", "–": "-", "“": '"', "”": '"', "‘": "'", "’": "'",
            "…": "...", "•": "-"}
    count = 0
    for src, dst in subs.items():
        n = text.count(src)
        if n:
            count += n
            text = text.replace(src, dst)
    # An em dash collapsed to a comma leaves orphaned punctuation behind.
    text = re.sub(r",\s*,", ",", text)
    text = re.sub(r"\s+,", ",", text)
    text = re.sub(r"\.\s*\.", ".", text)
    if count:
        report.append(f"typography: {count} substitution(s)")
    return text


def clean_lexicon(text, lex, report):
    # URLs are left untouched: split them out, clean around them, put back.
    parts = URL_RE.split(text)
    urls = URL_RE.findall(text)
    swaps = 0
    # Longest match first, so "delve into" fires before "delve" and never
    # leaves a doubled word behind.
    entries = sorted(lex.get("words", []) + lex.get("phrases", []),
                     key=lambda e: len(e["find"]), reverse=True)
    for entry in entries:
        find = entry["find"]
        replace = entry["replace"]
        pattern = re.compile(r"\b" + re.escape(find).replace(r"\ ", r"\s+") + r"\b",
                             re.IGNORECASE)

        def sub(m, replace=replace):
            word = m.group(0)
            if word[:1].isupper():
                return replace[:1].upper() + replace[1:] if replace else ""
            return replace

        for i, part in enumerate(parts):
            new, n = pattern.subn(sub, part)
            if n:
                swaps += n
                parts[i] = new
    text = "".join(p + (urls[i] if i < len(urls) else "")
                   for i, p in enumerate(parts))
    # A deleted phrase leaves double spaces and stray commas behind.
    text = re.sub(r" {2,}", " ", text)
    text = re.sub(r"\s+,", ",", text)
    text = re.sub(r",\s*\.", ".", text)
    if swaps:
        report.append(f"slop lexicon: {swaps} swap(s)")
    return text


def flag_structures(text, lex):
    flags = []
    for s in lex.get("structures", []):
        try:
            n = len(re.compile(s["regex"], re.MULTILINE).findall(text))
        except re.error:
            continue
        if n:
            flags.append(f"{s['id']}: {n} occurrence(s) - rewrite by hand")
    return flags


def humanize(text, lex):
    report = []
    text = clean_invisible(text, report)
    text = clean_typography(text, report)
    text = clean_lexicon(text, lex, report)
    flags = flag_structures(text, lex)
    return text, report, flags


def main():
    ap = argparse.ArgumentParser(description="Clean a draft of AI fingerprints.")
    ap.add_argument("file", help="draft text file")
    ap.add_argument("-o", "--output", help="write cleaned text here")
    ap.add_argument("--report", action="store_true",
                    help="show every change made")
    args = ap.parse_args()
    lex = load_lexicon()
    with open(args.file, encoding="utf-8") as f:
        text = f.read()
    clean, report, flags = humanize(text, lex)
    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            f.write(clean)
    else:
        print(clean)
    if args.report:
        print("\nCHANGES", file=sys.stderr)
        for line in report or ["(none)"]:
            print(f"  - {line}", file=sys.stderr)
    if flags:
        print("\nSTRUCTURAL FLAGS - rewrite these lines by hand:", file=sys.stderr)
        for flag in flags:
            print(f"  - {flag}", file=sys.stderr)


if __name__ == "__main__":
    main()
