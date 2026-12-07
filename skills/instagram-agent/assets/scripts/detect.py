#!/usr/bin/env python3
"""Score a draft on five human-writing checks.

Usage:
    python3 detect.py draft.txt            # score it, five checks
    python3 detect.py before.txt after.txt # prove the delta

Five signals, 0-100, higher is more human. The verdict weights the mean at
60% and the weakest single check at 40%, because one signal is enough. PASS
needs an overall of 70+ with no check below 55.

These are five local heuristics modelled on the signals public detectors key
on. They run entirely on the person's machine and nothing is uploaded. They
are NOT GPTZero, Originality, Copyleaks, Winston or Turnitin, they do not
call those APIs, and they cannot promise those verdicts. Never tell a person
their text is undetectable.
"""

import argparse
import json
import re
import statistics
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
LEXICON = HERE.parent / "slop.json"

WORD_RE = re.compile(r"[A-Za-z0-9'’]+")
SENT_RE = re.compile(r"[^.!?]+[.!?]+")
NUMBERS_RE = re.compile(r"\$?\d[\d,]*\.?\d*%?")
PROPER_RE = re.compile(r"\b[A-Z][a-z]{2,}\b")
CONTRACTIONS_RE = re.compile(
    r"(?i)\b(?:don't|can't|won't|isn't|aren't|wasn't|weren't|doesn't|didn't|"
    r"haven't|hasn't|hadn't|wouldn't|couldn't|shouldn't|it's|that's|there's|"
    r"here's|what's|let's|i'm|you're|we're|they're|i've|we've|they've|i'll|"
    r"you'll|he'll|she'll|we'll|they'll|i'd|you'd|he'd|she'd|we'd|they'd)\b")
PRONOUNS_RE = re.compile(r"(?i)\b(?:i|me|my|mine|we|us|our|you|your|yours)\b")


def load_lexicon():
    with open(LEXICON, encoding="utf-8") as f:
        return json.load(f)


def clamp(n):
    return max(0.0, min(100.0, n))


def scale(value, human, machine):
    """Map value onto 0-100 where `human` -> 100 and `machine` -> 0."""
    if human == machine:
        return 50.0
    return clamp((value - machine) / (human - machine) * 100)


def sentences(text):
    return [s.strip() for s in SENT_RE.findall(text) if len(s.split()) > 2]


def words(text):
    return WORD_RE.findall(text)


def check_burstiness(text):
    """Humans vary sentence length hard. Models write even."""
    lens = [len(s.split()) for s in sentences(text)]
    if len(lens) < 4:
        return 50.0, "too short to judge"
    mean = statistics.mean(lens)
    cv = statistics.pstdev(lens) / mean if mean else 0
    score = scale(cv, human=0.70, machine=0.22)
    return score, f"variation {cv:.2f} across {len(lens)} sentences (want 0.55+)"


def check_specificity(text):
    """Numbers, names and concrete nouns. Slop is abstract."""
    w = words(text)
    if len(w) < 25:
        return 50.0, "too short to judge"
    per100 = 100 / len(w)
    hits = len(NUMBERS_RE.findall(text)) + len(set(PROPER_RE.findall(text)))
    density = hits * per100
    score = scale(density, human=6.0, machine=0.5)
    return score, f"{hits} concrete markers, {density:.1f} per 100 words (want 4+)"


def check_slop(text, lex):
    """Stock vocabulary density against the lexicon."""
    w = words(text)
    if not w:
        return 50.0, "empty"
    hits, found = 0, []
    used = []
    # Longest match first, and a match inside an already-counted span is not
    # counted again: "delve into" is one hit, not "delve" plus "delve into".
    entries = sorted(lex.get("words", []) + lex.get("phrases", []),
                     key=lambda e: len(e["find"]), reverse=True)
    for entry in entries:
        pattern = re.compile(r"\b" + re.escape(entry["find"]).replace(r"\ ", r"\s+") + r"\b",
                             re.IGNORECASE)
        fresh = [m for m in pattern.finditer(text)
                 if not any(m.start() < end and m.end() > start
                            for start, end in used)]
        if fresh:
            hits += len(fresh)
            used.extend((m.start(), m.end()) for m in fresh)
            found.append(entry["find"])
    density = hits * 100 / len(w)
    score = scale(density, human=0.0, machine=4.0)
    detail = f"{hits} stock terms, {density:.1f} per 100 words"
    if found:
        detail += " (" + ", ".join(sorted(found)[:4]) + (", ..." if len(found) > 4 else "") + ")"
    return score, detail


def check_fingerprint(text):
    """Characters a phone keyboard does not produce."""
    invisible = sum(1 for c in text if unicodedata.category(c) == "Cf")
    em = text.count("—")
    curly = sum(text.count(c) for c in "‘’“”")
    ellip = text.count("…")
    nbsp = sum(text.count(c) for c in "   ")
    total = invisible * 4 + em * 2 + curly + ellip + nbsp
    per1k = total * 1000 / max(len(text), 1)
    score = scale(per1k, human=0.0, machine=12.0)
    detail = (f"{invisible} invisible, {em} em dash, {curly} curly quote, "
              f"{ellip} ellipsis, {nbsp} hard space")
    return score, detail


def check_voice(text, lex):
    """Contractions, person, and the shapes models default to."""
    w = words(text)
    if len(w) < 25:
        return 50.0, "too short to judge"
    per100 = 100 / len(w)
    contractions = len(CONTRACTIONS_RE.findall(text)) * per100
    person = len(PRONOUNS_RE.findall(text)) * per100
    tells = 0
    names = []
    for s in lex.get("structures", []):
        try:
            n = len(re.compile(s["regex"], re.MULTILINE).findall(text))
        except re.error:
            continue
        if n:
            tells += n
            names.append(s["id"])
    bullets = [len(b.split()) for b in re.findall(r"(?m)^\s*[-*•]\s+(.+)$", text)]
    uniform = (len(bullets) >= 3 and statistics.pstdev(bullets) < 1.6)
    score = (scale(contractions, human=3.0, machine=0.0) * 0.35
             + scale(person, human=8.0, machine=1.0) * 0.35
             + clamp(100 - tells * 22) * 0.30)
    if uniform:
        score -= 12
        names.append("uniform-bullets")
    detail = (f"{contractions:.1f} contractions, {person:.1f} personal pronouns "
              f"per 100 words, {tells} structural tell(s)")
    if names:
        detail += " [" + ", ".join(names[:4]) + "]"
    return clamp(score), detail


CHECKS = ["BURSTINESS", "SPECIFICITY", "SLOP DENSITY", "FINGERPRINT", "VOICE"]


def run(text, lex):
    results = {}
    results["BURSTINESS"] = check_burstiness(text)
    results["SPECIFICITY"] = check_specificity(text)
    results["SLOP DENSITY"] = check_slop(text, lex)
    results["FINGERPRINT"] = check_fingerprint(text)
    results["VOICE"] = check_voice(text, lex)
    scores = [results[c][0] for c in CHECKS]
    # The weakest check drags the verdict: a detector only needs one signal.
    overall = statistics.mean(scores) * 0.6 + min(scores) * 0.4
    verdict = "PASS" if overall >= 70 and min(scores) >= 55 else (
        "REVIEW" if overall >= 50 else "FLAGGED")
    return results, overall, verdict


def bar(score, width=24):
    filled = int(round(score / 100 * width))
    return "#" * filled + "." * (width - filled)


def render(results, overall, verdict, label=None, out=sys.stdout):
    if label:
        print(f"  {label}", file=out)
    for name in CHECKS:
        score, detail = results[name]
        print(f"  {name:<12} {bar(score)} {score:5.1f}    {detail}", file=out)
    print("  " + "-" * 60, file=out)
    print(f"  HUMAN SCORE   {bar(overall)} {overall:5.1f}   {verdict}", file=out)


def main():
    ap = argparse.ArgumentParser(description="Score a draft's human signals.")
    ap.add_argument("files", nargs="+", help="one file, or before + after")
    args = ap.parse_args()
    lex = load_lexicon()
    if len(args.files) == 1:
        with open(args.files[0], encoding="utf-8") as f:
            text = f.read()
        results, overall, verdict = run(text, lex)
        render(results, overall, verdict)
    elif len(args.files) == 2:
        with open(args.files[0], encoding="utf-8") as f:
            before = f.read()
        with open(args.files[1], encoding="utf-8") as f:
            after = f.read()
        rb, ob, vb = run(before, lex)
        ra, oa, va = run(after, lex)
        render(rb, ob, vb, label="BEFORE")
        print()
        render(ra, oa, va, label="AFTER")
        print()
        print(f"  DELTA  {oa - ob:+.1f}  ({vb} -> {va})")
    else:
        ap.error("give one file, or before + after")


if __name__ == "__main__":
    main()
