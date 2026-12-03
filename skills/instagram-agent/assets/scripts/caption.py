#!/usr/bin/env python3
"""Lint an Instagram caption the way the feed shows it.

Usage:
    python3 caption.py caption.txt
    python3 caption.py caption.txt --keywords "client proposals,agency pricing"

Instagram gives a caption about 125 characters in the feed and hides the rest
behind a tap. Almost every caption that fails, fails there. So the first thing
this prints is that window, as a box, the way a scrolling stranger reads it.

The 125-character cut is an approximation. The real number moves with the
device and the font, so treat a first line that lands at 120 as safe and one
engineered to end at exactly 125 as a risk. Hashtags are capped at five per
post (Instagram cut the cap from 30 on 18 December 2025).
"""

import argparse
import re
import sys

LIMIT = 2200             # Instagram's hard caption limit.
TRUNCATE = 125           # Roughly where the feed cuts to "... more".
HASHTAG_LIMIT = 5
EMOJI_RE = re.compile(
    r"[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]")
TAG_RE = re.compile(r"#\w+")
URL_RE = re.compile(r"https?://\S+|www\.\S+")
CONCRETE_RE = re.compile(r"\$?\d[\d,]*\.?\d*%?|\b[A-Z][a-z]{2,}\b")
ASK_RE = re.compile(
    r"(?i)\b(?:comment|save|share|follow|dm|message|tap|click|vote|reply)\b")
GENERIC_TAGS = {"viral", "fyp", "explorepage", "foryou", "reels", "instagram",
                "trending", "explore", "instagood", "love", "photooftheday"}


def visible_window(text, cut=TRUNCATE):
    return text[:cut]


def render_box(window, truncated, out=sys.stdout, width=52):
    print("  WHAT THE FEED SHOWS", file=out)
    print("  +" + "-" * width + "+", file=out)
    shown = " ".join(window.split())
    while shown:
        line, shown = shown[:width], shown[width:]
        print(f"  | {line:<{width}} |", file=out)
    if truncated:
        print("  +" + "-" * (width - 10) + " ... more +", file=out)
    else:
        print("  +" + "-" * width + "+", file=out)


def analyse(text, cut=TRUNCATE, keywords=None):
    text = text.strip("\n")
    checks = []

    def add(name, status, detail):
        checks.append((name, status, detail))

    chars = len(text)
    add("LENGTH", "FAIL" if chars > LIMIT else "PASS",
        f"{chars} / {LIMIT} characters")
    first_line = text.split("\n", 1)[0].strip()
    if not first_line:
        add("FIRST LINE", "FAIL", "the caption opens on a blank line")
    elif len(first_line) > cut:
        add("FIRST LINE", "WARN",
            f"{len(first_line)} characters, so it gets cut at {cut} mid-thought")
    else:
        add("FIRST LINE", "PASS",
            f"{len(first_line)} characters, lands whole")
    window = visible_window(text, cut)
    add("HOOK IS CONCRETE",
        "PASS" if CONCRETE_RE.search(window) else "WARN",
        ("numbers or names in the visible window" if CONCRETE_RE.search(window)
         else "nothing concrete in the visible window"))
    tags = TAG_RE.findall(text)
    if len(tags) > HASHTAG_LIMIT:
        add("HASHTAGS", "FAIL",
            f"{len(tags)} tags, over Instagram's cap of {HASHTAG_LIMIT}. "
            "Cut to the five most specific.")
    elif tags:
        filler = [t for t in tags if t[1:].lower() in GENERIC_TAGS]
        if filler:
            add("HASHTAGS", "WARN",
                f"{len(tags)} tags, {len(filler)} of them generic "
                f"({', '.join(filler)}). Generic tags describe nothing.")
        else:
            add("HASHTAGS", "PASS",
                f"{len(tags)} tag(s): {' '.join(tags)}")
    else:
        add("HASHTAGS", "PASS", "no tags, which is fine")
    if tags and any(t in window for t in tags):
        add("TAG PLACEMENT", "WARN",
            "a hashtag is inside the visible window, where it reads as noise")
    else:
        add("TAG PLACEMENT", "PASS", "tags are below the fold")
    links = URL_RE.findall(text)
    add("LINKS", "WARN" if links else "PASS",
        ("captions are not clickable; put the link in the bio or a DM"
         if links else "no links in the caption"))
    asks = ASK_RE.findall(text)
    if len(asks) == 1:
        add("ONE ASK", "PASS", f"one call to action: {asks[0]}")
    elif not asks:
        add("ONE ASK", "WARN", "no call to action. Decide what this post is for")
    else:
        add("ONE ASK", "WARN", f"{len(asks)} calls to action. Two asks is the same as none.")
    if keywords:
        missing = [k for k in keywords if k.lower() not in text.lower()]
        if missing:
            add("SEARCH TERMS", "WARN",
                f"{len(keywords) - len(missing)}/{len(keywords)} present. "
                f"Missing: {', '.join(missing)}")
        else:
            add("SEARCH TERMS", "PASS",
                f"all {len(keywords)} present as phrases")
    emoji = len(EMOJI_RE.findall(text))
    if chars and emoji / max(chars, 1) * 100 > 4:
        add("EMOJI", "WARN", f"{emoji} emoji, over 4 per 100 characters")
    else:
        add("EMOJI", "PASS", f"{emoji} emoji")
    verdict = "READY" if all(s != "FAIL" for _, s, _ in checks) else "FIX"
    return {"checks": checks, "window": window,
            "truncated": len(text) > cut, "verdict": verdict}


def main():
    ap = argparse.ArgumentParser(description="Lint an Instagram caption.")
    ap.add_argument("file", help="caption text file")
    ap.add_argument("--keywords", default="",
                    help="comma-separated search terms to check for")
    args = ap.parse_args()
    with open(args.file, encoding="utf-8") as f:
        text = f.read()
    keywords = [k.strip() for k in args.keywords.split(",") if k.strip()]
    result = analyse(text, keywords=keywords)
    render_box(result["window"], result["truncated"])
    print()
    for name, status, detail in result["checks"]:
        print(f"  {status:<4}  {name:<14} {detail}")
    print()
    print(f"  LINTER: {result['verdict']}")


if __name__ == "__main__":
    main()
