#!/usr/bin/env python3
"""Turn a Reel script into a timed beat sheet before shooting it.

Usage:
    python3 beats.py script.txt --target 30
    python3 beats.py script.txt --wpm 185 --target 45

A beat is a paragraph (blank-line separated) or, without blank lines, a
sentence. Timing uses the speaking rate, default 165 words per minute; pass
--wpm with the person's own rate once they have timed themselves reading a
script out loud. Most people land between 150 and 200.

Flags, the four things that kill a Reel in the edit: a hook that runs past
three seconds, a beat long enough for the viewer to leave (over 4s on one
frame), a run of beats with nothing concrete in them, and no loop back to the
first line.
"""

import argparse
import re
import sys

WORD_RE = re.compile(r"[A-Za-z0-9'’]+(?:[.,]\d+)?|\$\s?\d[\d,]*\.?\d*|%")
NUMBER_RE = re.compile(r"\$?\s?\d[\d,]*\.?\d*\s?%?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b", re.I)
SENT_RE = re.compile(r"[^.!?]+[.!?]+|[^.!?]+$")


def words(text):
    return WORD_RE.findall(re.sub(r"(?<=\d),(?=\d)", "", text))


def tc(seconds):
    return f"{int(seconds // 60)}:{seconds % 60:04.1f}"


def split_beats(raw):
    """Blank-line paragraphs are beats; otherwise each sentence is a beat."""
    paras = [p.strip() for p in raw.strip().split("\n\n") if p.strip()]
    if len(paras) > 1:
        return paras
    text = " ".join(paras)
    return [s.strip() for s in SENT_RE.findall(text) if s.strip()]


def analyse(raw, wpm=165, target=None):
    wps = wpm / 60.0
    beats = split_beats(raw)
    timed = []
    t = 0.0
    for beat in beats:
        n = len(words(beat))
        dur = n / wps if n else 0.0
        timed.append({"text": beat, "words": n, "start": t, "dur": dur})
        t += dur
    total_words = sum(b["words"] for b in timed)
    flags = []
    if timed and timed[0]["dur"] > 3.0:
        flags.append(f"Hook runs {timed[0]['dur']:.1f}s. A hook past 3s is a "
                     "viewer already gone.")
    for i, b in enumerate(timed):
        if b["dur"] > 4.0:
            flags.append(f"Beat {i + 1} runs {b['dur']:.1f}s on one frame. "
                         "Split the line or change what is on screen inside it.")
    concrete_runs = 0
    longest_run = 0
    for b in timed:
        if NUMBER_RE.search(b["text"]):
            concrete_runs = 0
        else:
            concrete_runs += 1
            longest_run = max(longest_run, concrete_runs)
    if longest_run >= 3:
        flags.append(f"{longest_run} beats in a row with nothing concrete in "
                     "them. Put a number, a name or a date in one.")
    if len(timed) > 2:
        first_words = {w.lower().strip("'’") for w in words(timed[0]["text"])}
        last_words = {w.lower().strip("'’") for w in words(timed[-1]["text"])}
        if not (first_words & last_words):
            flags.append("No loop: the last beat does not echo a word from "
                         "the hook. Second watches are free reach.")
    if target is not None:
        diff = target - t
        if diff > 0:
            flags.append(f"{diff:.1f}s under target. Either add "
                         f"{int(diff * wps)} words or shoot it short. Short "
                         "is usually right.")
        elif diff < 0:
            flags.append(f"{-diff:.1f}s over target. Cut "
                         f"{int(-diff * wps)} words or a beat.")
    return {
        "beats": timed, "total": t, "words": total_words,
        "wpm": wpm, "target": target, "flags": flags,
    }


def render(a, out=sys.stdout):
    print(f"BEAT SHEET  ·  {a['words']} words  ·  ~{a['total']:.1f}s "
          f"at {a['wpm']} wpm" +
          (f"  ·  target {a['target']}s" if a['target'] else ""), file=out)
    print("=" * 72, file=out)
    for i, b in enumerate(a["beats"]):
        label = "HOOK" if i == 0 else ("CTA" if i == len(a["beats"]) - 1 else "")
        print(f"  {tc(b['start'])}  {b['dur']:4.1f}s  {label:<5} {b['text'][:70]}",
              file=out)
        if b["dur"] > 4.0:
            print(" " * 24 + f"^ {b['dur']:.1f}s on one beat", file=out)
    print("-" * 72, file=out)
    for flag in a["flags"]:
        print(f"  - {flag}", file=out)
    if not a["flags"]:
        print("  - Clean. Shoot it.", file=out)


def main():
    ap = argparse.ArgumentParser(description="Time a Reel script.")
    ap.add_argument("file", help="script text file")
    ap.add_argument("--wpm", type=float, default=165,
                    help="speaking rate (default 165)")
    ap.add_argument("--target", type=float, default=None,
                    help="target length in seconds")
    args = ap.parse_args()
    with open(args.file, encoding="utf-8") as f:
        raw = f.read()
    render(analyse(raw, wpm=args.wpm, target=args.target))


if __name__ == "__main__":
    main()
