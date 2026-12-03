#!/usr/bin/env python3
"""Score Instagram Reel hooks on five properties.

Usage:
    python3 hookscore.py hooks.txt              # rank the options in a file
    python3 hookscore.py --hook "one line"      # score a single hook

Each hook is scored 0-100 on LENGTH, SPECIFICITY, STAKES, FRONTLOAD and
ADDRESS. The overall score weights the mean at 60% and the weakest property
at 40%, minus 15 per dealbreaker, because one bad property is enough for the
thumb to keep moving. STRONG needs 70+ overall with no property below 55
and no dealbreakers; OK needs 50+; anything else is WEAK.

The honest limit, measured on 74 real hooks: this catches bad hooks well and
does not pick winners. Use it to kill the obviously weak hooks before
shooting, then trust the retention graph.
"""

import argparse
import re
import statistics
import sys

WORD_RE = re.compile(r"[A-Za-z0-9'’]+(?:[.,]\d+)?|\$\s?\d[\d,]*\.?\d*|%")
NUMBER_RE = re.compile(r"\$?\s?\d[\d,]*\.?\d*\s?%?")
PROPER_RE = re.compile(r"\b[A-Z][a-z]{2,}\b")
EMOJI_RE = re.compile(
    r"[\U0001F300-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F]")
HASHTAG_RE = re.compile(r"#\w+")

SPOKEN_NUMBERS = {
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
    "nine", "ten", "eleven", "twelve", "twenty", "thirty", "forty", "fifty",
    "sixty", "seventy", "eighty", "ninety", "hundred", "thousand", "million",
    "billion", "first", "second", "third",
}
MONEY_WORDS = {
    "dollar", "dollars", "bucks", "cents", "grand", "revenue", "profit",
    "salary", "price", "cost", "paid", "spent", "saved", "earned", "made",
}
STAKES = {
    "lost", "lose", "losing", "cost", "costs", "failed", "fail", "fired",
    "fired", "broke", "broken", "refund", "mistake", "wrong", "risk",
    "risky", "danger", "warning", "never", "worst", "regret", "ruined",
    "wasted", "waste", "deadline", "missed", "fired", "quit", "scam",
    "lie", "lied", "secret", "hidden", "banned", "blocked", "rejected",
}
WEAK_OPENERS = {
    "hey", "hi", "hello", "welcome", "so", "okay", "ok", "well", "today",
    "guys", "everyone", "in", "this", "let", "i", "we",
}
IMPERATIVES = {
    "stop", "start", "quit", "never", "do", "try", "steal", "watch", "read",
    "listen", "check", "fix", "cut", "skip", "buy", "sell", "post", "send",
}

DEALBREAKERS = [
    (re.compile(r"(?i)^\s*stop scrolling\b"),
     "Opens with \"stop scrolling\". Asking for attention proves it has not "
     "been earned."),
    (re.compile(r"(?i)\b(?:in (?:this|today'?s) (?:video|reel)|i'?m going to "
                r"show you|i'?ll show you how)\b"),
     "Video preamble. Delete it and open on the payoff."),
    (re.compile(r"(?i)^\s*(?:hey |hi |what'?s up |welcome )"),
     "Greeting. Nobody came to the feed to be greeted."),
    (HASHTAG_RE, "Hashtag in the hook. Hashtags belong at the bottom of the "
                 "caption, if anywhere."),
    (EMOJI_RE, "Emoji in the hook. On-screen text at hook size has room for "
               "words or for an emoji, not both."),
]


def clamp(n):
    return max(0.0, min(100.0, n))


def words(text):
    return WORD_RE.findall(re.sub(r"(?<=\d),(?=\d)", "", text))


def check_length(text):
    """A hook has to land before the thumb moves. Roughly two seconds."""
    w = words(text)
    n = len(w)
    secs = n / 2.75  # ~165 words per minute, spoken
    chars = len(text.strip())
    if 5 <= n <= 12:
        score = 100.0
    elif n < 5:
        score = clamp(100 - (5 - n) * 20)
    else:
        score = clamp(100 - (n - 12) * 11)
    if chars > 60:  # two lines of big on-screen text
        score -= 12
    return clamp(score), f"{n} words, {chars} chars, ~{secs:.1f}s spoken (want 5-12 words)"


def check_specificity(text):
    """One concrete thing beats three abstract ones."""
    nums = [n.strip() for n in NUMBER_RE.findall(text) if n.strip()]
    propers = set(PROPER_RE.findall(text))
    low = [w.lower().strip("'’") for w in words(text)]
    spoken = [w for w in low if w in SPOKEN_NUMBERS or w in MONEY_WORDS]
    hits = len(nums) + len(propers) + len(spoken)
    score = 15.0 if hits == 0 else clamp(45 + hits * 30)
    found = ", ".join(nums[:2] + sorted(propers)[:2] + spoken[:2])
    return score, (f"{hits} concrete marker(s)" + (f": {found}" if found else
                   " - no number, no name, nothing checkable"))


def check_stakes(text):
    """Tension, cost, negation. Something the viewer might lose."""
    w = [x.lower().strip("'’") for x in words(text)]
    hits = [x for x in w if x in STAKES]
    markers = sorted(set(hits))
    if re.search(r"\$\s?\d", text):
        markers.append("a price")
    n = len(markers)
    score = {0: 20.0, 1: 70.0}.get(n, 100.0)
    detail = f"{n} tension marker(s)" + (f": {', '.join(markers[:4])}" if markers else
                                         " - nothing is at stake in this line")
    return clamp(score), detail


def check_frontload(text):
    """The interesting word cannot be in position nine."""
    w = words(text)
    if not w:
        return 0.0, "empty"
    low = [x.lower().strip("'’") for x in w]
    opener = " ".join(low[:2])
    penalty = 0
    hit_opener = None
    for weak in WEAK_OPENERS:
        if opener.startswith(weak) or low[0] == weak:
            penalty, hit_opener = 30, weak
            break
    payload = None
    for i, token in enumerate(low):
        if (token in STAKES or token in SPOKEN_NUMBERS or token in MONEY_WORDS
                or NUMBER_RE.match(w[i]) or (i and PROPER_RE.match(w[i]))):
            payload = i
            break
    if payload is None:
        base = 30.0
        where = "no payload word anywhere in the line"
    elif payload <= 3:
        base = 100.0
        where = f"payload at word {payload + 1}"
    elif payload <= 6:
        base = 70.0
        where = f"payload at word {payload + 1}, could move forward"
    else:
        base = 40.0
        where = f"payload at word {payload + 1}, too late"
    detail = where + (f"; weak opener \"{hit_opener}\"" if hit_opener else "")
    return clamp(base - penalty), detail


def check_address(text):
    """Aimed at one viewer, or floating in the air."""
    low = text.lower()
    w = [x.lower().strip("'’") for x in words(text)]
    if re.search(r"\b(you|your|you're|youre|yourself)\b", low):
        return 100.0, "speaks to the viewer"
    if w and w[0] in IMPERATIVES:
        return 90.0, f"imperative opener (\"{w[0]}\")"
    if re.search(r"\b(i|my|me|we|our)\b", low):
        return 70.0, "first person, no viewer named"
    return 35.0, "third person, nobody in the room"


CHECKS = ["LENGTH", "SPECIFICITY", "STAKES", "FRONTLOAD", "ADDRESS"]


def run(text):
    results = {
        "LENGTH": check_length(text),
        "SPECIFICITY": check_specificity(text),
        "STAKES": check_stakes(text),
        "FRONTLOAD": check_frontload(text),
        "ADDRESS": check_address(text),
    }
    flags = [msg for pattern, msg in DEALBREAKERS if pattern.search(text)]
    scores = [results[c][0] for c in CHECKS]
    overall = statistics.mean(scores) * 0.6 + min(scores) * 0.4 - len(flags) * 15
    overall = clamp(overall)
    verdict = "STRONG" if overall >= 70 and min(scores) >= 55 and not flags else (
        "OK" if overall >= 50 else "WEAK")
    return results, overall, verdict, flags


def bar(score, width=24):
    filled = int(round(score / 100 * width))
    return "#" * filled + "." * (width - filled)


def render_one(text, results, overall, verdict, flags, out=sys.stdout):
    print(f"{overall:5.1f} {verdict:<6} {text[:80]}", file=out)
    for name in CHECKS:
        score, detail = results[name]
        print(f"        {name:<12} {bar(score)} {score:5.1f}  {detail}", file=out)
    weakest = min(CHECKS, key=lambda c: results[c][0])
    print(f"        weakest: {weakest} ({results[weakest][0]:.0f})", file=out)
    for flag in flags:
        print(f"        dealbreaker: {flag}", file=out)


def main():
    ap = argparse.ArgumentParser(description="Score Reel hooks.")
    ap.add_argument("file", nargs="?", help="file with one hook per line")
    ap.add_argument("--hook", help="score a single hook")
    args = ap.parse_args()
    if args.hook:
        hooks = [args.hook]
    elif args.file:
        with open(args.file, encoding="utf-8") as f:
            hooks = [line.strip() for line in f if line.strip()]
    else:
        ap.error("give a file or --hook")
    rows = []
    for hook in hooks:
        results, overall, verdict, flags = run(hook)
        rows.append((overall, hook, results, verdict, flags))
    rows.sort(key=lambda r: r[0], reverse=True)
    print("HOOK RANKING")
    print("=" * 78)
    for overall, hook, results, verdict, flags in rows:
        render_one(hook, results, overall, verdict, flags)


if __name__ == "__main__":
    main()
