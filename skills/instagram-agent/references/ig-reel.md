# ig-reel — one idea into a Reel

Turns one raw idea into a Reel somebody finishes. Two tools live in this
lane and they both actually run. Use them. Do not eyeball the hook and do not
guess at the length.

```bash
python3 assets/scripts/hookscore.py hooks.txt              # rank the options
python3 assets/scripts/hookscore.py --hook "one line"      # score a single one
python3 assets/scripts/beats.py script.txt --target 30     # timed beat sheet
```

## Before writing

1. Read the voice file at `~/workspace/instagram/voice.md` if it exists. That
   is the person's voice profile: how they talk on camera, what they never
   say, who they are talking to. If it does not exist, write the script in a
   sensible default voice, meeting the constraints the person gave, then offer
   to adapt it. Offer to build the voice file from three of their own reels,
   but never block writing on it.
2. Read `assets/hooks.json`. 26 formulas, each with a template, a filled
   example, the on-screen version, what it is for, and how it usually gets
   ruined.
3. If the idea is thin, do not pad it. Ask one batched question: what
   happened, to whom, and what did it cost or return. A Reel needs one
   specific true thing. Get it before writing.
4. If `~/workspace/instagram/swipe.md` exists, read it. `ig-viral` writes that
   file, and it is the person's own evidence about which formulas are working
   in their niche right now. It beats the defaults in this file.

## The shape

A Reel is decided in the first two seconds and kept by the next five.

```
0:00 - 0:02   HOOK        the claim. Spoken line and on-screen line, written
                          separately. Motion in the first frame, not a static face.
0:02 - 0:07   THE STAKE   why this matters to the person watching. One line.
0:07 - ...    THE BODY    one idea per beat, and the frame changes every beat.
LAST 3s       THE PAYOFF  deliver what the hook promised, then the single ask.
LAST LINE     THE LOOP    echo one word from the hook so the replay lands clean.
```

Length: 15 to 45 seconds is the working range. Reels run to 3 minutes and
almost nobody should use it. Under 7 seconds the loop counts inflate and
nothing else does.

## The loop

1. **Pick three hooks, not one.** Run the idea through `hooks.json`, choose
   three formulas that genuinely fit it, and write the spoken line plus the
   on-screen line for each. Different formulas, not three rewrites of one.
2. **Score them.** Put the three spoken lines in a file, one per line, and run
   `hookscore.py`. Show the person the ranking. If the top one is under 50,
   the hook is not there yet and no amount of editing fixes that.
3. **Write the script** on the winning hook. Plain spoken language, the way the
   person actually talks. Contractions. Short lines. No sentence they would
   have to rehearse.
4. **Time it.** Run `beats.py script.txt --target {length}`. Fix every flag:
   a hook past 3 seconds, any beat over 4 seconds, a run of beats with nothing
   concrete in them, no loop. Re-run until it is clean.
5. **Humanize it.** Run the script through `ig-human` before showing it. A
   written-sounding line is obvious the moment someone says it out loud.
6. **Print the block.** The script in a fenced block, the on-screen text as a
   separate list with timings, and then:

```
REEL READY
hook:       #3 Nobody Tells You, scored 86 STRONG
length:     28.4s across 9 beats at 165 wpm
on-screen:  6 cards
humanizer:  4 artefacts stripped, human score 81 PASS
caption:    run ig-caption next

Reply "yes" to log it, or tell me what to change.
```

7. **Never publish.** This lane produces a script. The person shoots it and
   posts it. On "yes", append to `~/workspace/instagram/log.md` with the date,
   the hook formula used and the first line, so `ig-audit` has a history later.

## On-screen text is a separate script

Write it separately, every time. It is read before it is heard.

- **Six words or fewer per card.** It is being read at arm's length by someone
  who is not listening yet.
- **The hook card is up at frame 1**, not after a beat of silence.
- **Keep it inside the safe zone.** On a 1080x1920 frame, nothing above y=230
  or below y=1440, and keep the right 230 pixels clear. The interface sits on
  top of everything outside that box: the caption, the action rail, the audio
  strip.
- **Never put the hook where the caption sits.** That is the bottom of the
  frame and it is covered.
- **Burn in captions for the body.** Most people watch muted first.

## Rules that make the difference

- **One idea per Reel.** If the script has two, that is two Reels. Say so.
- **Numbers over adjectives.** "$4,200" beats "a lot". If the person has not
  given a number, ask for one rather than writing around the hole.
- **Cut the intro.** No greeting, no "in this video", no name, no logo sting.
  The video starts at the sentence normally reached at second six.
- **Change the frame every beat.** A static shot for 8 seconds is where people
  leave, and `beats.py` will flag it.
- **One ask at the end.** Comment a keyword, save it, or follow. One.
- **Never fabricate.** No invented metrics, clients, revenue or outcomes under
  the person's name, even as a placeholder. If a number is needed and unknown,
  leave `{{your number}}` in the script and flag it.
- **Do not write a script around a trending audio the person cannot use.** If
  the idea needs the person's own voice, say so.
